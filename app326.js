'use strict';

/* ====== بيانات وأدوات ====== */
const LS_KEY = 'taqsit_v1';
const APP_VERSION = '3.26';
const APP_VERSION_CODE = 47;
const UPDATE_BASE = 'https://mahmoudabdallah9686-ctrl.github.io/aqsati-app/';
const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const ORD = ['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر'];
function ordLabel(i){ return 'القسط ' + (ORD[i-1] || ('رقم ' + i)); }
const DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];

function defaultDB(){ return { customers: [], deals: [], payments: [], advances: [], orders: [], partners: [], settlements: [], withdrawals: [], stock: [], cashSales: [], deleted: {}, settings: { reminderDays: 2, lastNotify: '', profitPct: 30, capital: 0, cashAdjust: 0 } }; }
const COLLECTIONS = ['customers', 'deals', 'payments', 'advances', 'orders', 'partners', 'settlements', 'withdrawals', 'stock', 'cashSales'];
/* إعدادات الجهاز بس — مبتطلعش في نسخة احتياطية ولا تترفع على السيرفر */
const DEVICE_ONLY = ['syncKey', 'syncUrl', 'lastSync', 'pendingSync', 'pinHash', 'pinSalt', 'recoveryCode', 'lockEnabled', 'lastNotify'];
function cleanSettings(st){
  const out = Object.assign({}, st || {});
  DEVICE_ONLY.forEach(function(k){ delete out[k]; });
  return out;
}
let DB = defaultDB();
const state = { view: 'home', customerId: null, month: '', query: '' };

function loadDB(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(!raw) return;
    const d = JSON.parse(raw);
    if(d && typeof d === 'object'){
      DB = defaultDB();
      DB.customers = Array.isArray(d.customers) ? d.customers : [];
      DB.deals = Array.isArray(d.deals) ? d.deals : [];
      DB.payments = Array.isArray(d.payments) ? d.payments : [];
      DB.advances = Array.isArray(d.advances) ? d.advances : [];
      DB.orders = Array.isArray(d.orders) ? d.orders : [];
      DB.partners = Array.isArray(d.partners) ? d.partners : [];
      DB.settlements = Array.isArray(d.settlements) ? d.settlements : [];
      DB.withdrawals = Array.isArray(d.withdrawals) ? d.withdrawals : [];
      DB.stock = Array.isArray(d.stock) ? d.stock : [];
      DB.cashSales = Array.isArray(d.cashSales) ? d.cashSales : [];
      DB.deleted = (d.deleted && typeof d.deleted === 'object') ? d.deleted : {};
      DB.settings = Object.assign({ reminderDays: 2, lastNotify: '', profitPct: 30, capital: 0, cashAdjust: 0 }, d.settings || {});
    }
  }catch(e){ console.warn('load failed', e); }
}
function saveDB(){
  saveLocal();
  try{ scheduleSyncPush(); }catch(e){}
}
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function normDigits(s){
  return String(s == null ? '' : s)
    .replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 1632))
    .replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 1776));
}
function num(v){ const n = parseFloat(normDigits(v).replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0; }
function r2(n){ return Math.round(num(n) * 100) / 100; }
function fmt(n){ return Math.round(num(n)).toLocaleString('en-US'); }
function fmt2(n){ const v = r2(n); return Math.abs(v - Math.round(v)) < 0.005 ? fmt(v) : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function toISO(d){ const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function parseISO(s){
  if(!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
function todayISO(){ return toISO(new Date()); }
function monthKey(d){ return toISO(d).slice(0, 7); }
function addMonths(isoStr, n){
  const d = parseISO(isoStr) || new Date();
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const dim = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, dim));
  return toISO(target);
}
function daysBetween(aISO, bISO){
  const a = parseISO(aISO), b = parseISO(bISO);
  if(!a || !b) return 0;
  return Math.round((b - a) / 86400000);
}
function monthsBetween(fromISO, toISO){
  const a = parseISO(fromISO), b = parseISO(toISO);
  if(!a || !b || b <= a) return 0;
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  const dim = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
  const dayFrac = (b.getDate() - Math.min(a.getDate(), dim)) / dim;
  months += dayFrac;
  return Math.max(0, r2(months));
}

function dLabel(isoStr){
  const d = parseISO(isoStr);
  if(!d) return '—';
  const now = new Date();
  let s = d.getDate() + ' ' + MONTHS[d.getMonth()];
  if(d.getFullYear() !== now.getFullYear()) s += ' ' + d.getFullYear();
  return s;
}
function dFull(isoStr){
  const d = parseISO(isoStr);
  if(!d) return '—';
  return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
}
function dmLabel(isoStr){
  const d = parseISO(isoStr);
  if(!d) return '—';
  const now = new Date();
  let s = d.getDate() + '/' + (d.getMonth() + 1);
  if(d.getFullYear() !== now.getFullYear()) s += '/' + d.getFullYear();
  return s;
}
function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}
function waLink(phone){
  let p = normDigits(phone || '').replace(/[^\d+]/g, '');
  if(!p) return '';
  if(p.startsWith('+')) p = p.slice(1);
  else if(p.startsWith('00')) p = p.slice(2);
  else if(p.startsWith('0')) p = '2' + p;
  return 'https://wa.me/' + p;
}

/* ====== حسابات ====== */
function getCustomer(id){ return DB.customers.find(c => c.id === id); }
function getDeal(id){ return DB.deals.find(d => d.id === id); }
function dealsOf(cid){ return DB.deals.filter(d => d.customerId === cid); }
function paymentsOf(dealId){ return DB.payments.filter(p => p.dealId === dealId).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); }
function paidOf(dealId){ return paymentsOf(dealId).reduce((s, p) => s + num(p.amount), 0); }
function dealRemaining(deal){ return Math.max(0, r2(num(deal.total) - num(deal.down) - paidOf(deal.id))); }
function dealRows(deal){
  const insts = (deal.installments || []).slice().sort((a, b) => ((a.due || '') < (b.due || '') ? -1 : 1));
  const ids = {};
  insts.forEach(i => { ids[i.id] = true; });
  const byInst = {};
  let pool = 0;
  paymentsOf(deal.id).forEach(p => {
    if(p.instId && ids[p.instId]) byInst[p.instId] = r2((byInst[p.instId] || 0) + num(p.amount));
    else pool = r2(pool + num(p.amount));
  });
  const t = todayISO();
  return insts.map(i => {
    const amt = r2(i.amount);
    let paidPart = Math.min(amt, r2(byInst[i.id] || 0));
    const spill = r2((byInst[i.id] || 0) - paidPart);
    if(spill > 0.005) pool = r2(pool + spill);
    if(paidPart < amt - 0.005 && pool > 0.005){
      const take = Math.min(r2(amt - paidPart), pool);
      paidPart = r2(paidPart + take);
      pool = r2(pool - take);
    }
    let status = 'due';
    if(amt === 0) status = 'paid';
    else if(paidPart >= amt - 0.005) status = 'paid';
    else if(paidPart > 0.005) status = 'partial';
    const unpaid = Math.max(0, r2(amt - paidPart));
    const late = status !== 'paid' && i.due && i.due < t;
    return { id: i.id, due: i.due, amount: amt, paidPart: paidPart, unpaid: unpaid, partial: paidPart > 0.005, status: late ? 'late' : status, late: late };
  });
}
function customerSummary(cid){
  const ds = dealsOf(cid);
  let remaining = 0, late = 0, nextDue = null, lateCount = 0;
  ds.forEach(d => {
    remaining += dealRemaining(d);
    dealRows(d).forEach(r => {
      if(r.status === 'late'){ late += r.unpaid; lateCount++; }
      if(r.status !== 'paid' && r.due && (!nextDue || r.due < nextDue.due)) nextDue = { due: r.due, amount: r.unpaid, dealId: d.id };
    });
  });
  return { remaining: Math.round(remaining), late: Math.round(late), lateCount: lateCount, nextDue: nextDue, deals: ds.length };
}
function totals(){
  let owed = 0, late = 0, lateCount = 0;
  DB.customers.forEach(c => {
    const s = customerSummary(c.id);
    owed += s.remaining; late += s.late;
    if(s.late > 0) lateCount++;
  });
  return { owed: Math.round(owed), late: Math.round(late), lateCount: lateCount, customers: DB.customers.length };
}
function moneyTotals(){
  const baseAt = num(DB.settings.cashBaseAt);
  const hasBase = baseAt > 0;
  const after = function(r){ return num(r && r.createdAtMs) > baseAt; };
  let owed = 0, collected = 0, purchases = 0;
  let downSince = 0, purchasesSince = 0;
  DB.deals.forEach(d => {
    owed += dealRemaining(d);
    collected += num(d.down) + paidOf(d.id);
    const isNew = hasBase ? after(d) : false;
    if(!d.paidFromCustomer){
      purchases += num(d.buy);
      if(isNew) purchasesSince += num(d.buy);
    }
    if(isNew) downSince += num(d.down);
  });
  let paidSince = 0;
  if(hasBase) (DB.payments || []).forEach(p => { if(after(p)) paidSince += num(p.amount); });
  const capital = num(DB.settings.capital);
  const base = num(DB.settings.cashBase);
  const advAll = (DB.advances || []);
  const openAdv = advAll.filter(x => !x.returned).reduce((a, x) => a + num(x.amount), 0);
  const openAdvSince = hasBase ? advAll.filter(x => !x.returned && after(x)).reduce((a, x) => a + num(x.amount), 0) : 0;
  const payoutsAll = (DB.settlements || []);
  const payouts = payoutsAll.reduce((a, x) => a + num(x.amount), 0);
  const payoutsSince = hasBase ? payoutsAll.filter(after).reduce((a, x) => a + num(x.amount), 0) : 0;
  const wdAll = (DB.withdrawals || []);
  const withdrawn = wdAll.reduce((a, x) => a + num(x.amount), 0);
  const withdrawnSince = hasBase ? wdAll.filter(after).reduce((a, x) => a + num(x.amount), 0) : 0;
  const cash = hasBase ? (base + downSince + paidSince - purchasesSince - openAdvSince - payoutsSince - withdrawnSince) : 0;
  return {
    advances: Math.round(openAdv),
    payouts: Math.round(payouts),
    withdrawn: Math.round(withdrawn),
    owed: Math.round(owed),
    collected: Math.round(collected),
    purchases: Math.round(purchases),
    capital: Math.round(capital),
    adj: 0,
    base: Math.round(base),
    hasBase: hasBase,
    baseAt: baseAt,
    cash: Math.round(cash)
  };
}
function monthDue(mk){
  const out = [];
  DB.deals.forEach(d => {
    const c = getCustomer(d.customerId);
    if(!c) return;
    dealRows(d).forEach(r => {
      if(r.status === 'paid' || !r.due) return;
      if(r.due.slice(0, 7) === mk) out.push({ customer: c, deal: d, row: r });
    });
  });
  out.sort((a, b) => (a.row.due < b.row.due ? -1 : 1));
  return out;
}
function lateItems(){
  const out = [];
  DB.deals.forEach(d => {
    const c = getCustomer(d.customerId);
    if(!c) return;
    dealRows(d).forEach(r => { if(r.status === 'late') out.push({ customer: c, deal: d, row: r }); });
  });
  out.sort((a, b) => (a.row.due < b.row.due ? -1 : 1));
  return out;
}
function upcoming(days){
  const t = todayISO(), out = [];
  DB.deals.forEach(d => {
    const c = getCustomer(d.customerId);
    if(!c) return;
    dealRows(d).forEach(r => {
      if(r.status === 'paid' || !r.due) return;
      const diff = daysBetween(t, r.due);
      if(diff >= 0 && diff <= days) out.push({ customer: c, deal: d, row: r, diff: diff });
    });
  });
  out.sort((a, b) => (a.row.due < b.row.due ? -1 : 1));
  return out;
}

/* ====== شيت (نافذة) ====== */
function openSheet(html){
  document.getElementById('sheet').innerHTML = html;
  document.getElementById('sheetWrap').classList.remove('hidden');
}
function closeSheet(){
  document.getElementById('sheetWrap').classList.add('hidden');
  document.getElementById('sheet').innerHTML = '';
}


/* ====== زرار الرجوع في الأندرويد ====== */
window.aqsatiBack = function(){
  try{
    const wrap = document.getElementById('sheetWrap');
    if(wrap && !wrap.classList.contains('hidden')){ closeSheet(); return true; }
    if(state.view !== 'home'){ state.view = 'home'; state.customerId = null; render(); return true; }
  }catch(e){ }
  return false;
};

/* ====== الرسم ====== */
const mainEl = () => document.getElementById('main');

function render(){
  if(!state.month) state.month = monthKey(new Date());
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === state.view));
  const title = document.getElementById('title');
  if(state.view === 'home'){ title.textContent = 'أقساطي'; mainEl().innerHTML = viewHome(); }
  else if(state.view === 'customers'){ title.textContent = 'العملاء'; mainEl().innerHTML = viewCustomers(); }
  else if(state.view === 'month'){ title.textContent = 'مستحق الشهر'; mainEl().innerHTML = viewMonth(); }
  else if(state.view === 'late'){ title.textContent = 'المتأخرين'; mainEl().innerHTML = viewLate(); }
  else if(state.view === 'stock'){ title.textContent = 'بضاعة الدكان'; mainEl().innerHTML = viewStock(); }
  else if(state.view === 'advances'){ title.textContent = 'السلف'; mainEl().innerHTML = viewAdvances(); }
  else if(state.view === 'partners'){ title.textContent = 'أصحاب المال'; mainEl().innerHTML = viewPartners(); }
  else if(state.view === 'orders'){ title.textContent = 'طلبات قبل الشراء'; mainEl().innerHTML = viewOrders(); }
  else if(state.view === 'cash' || state.view === 'summary'){ title.textContent = 'الخزنة'; mainEl().innerHTML = viewCash(); }
  else if(state.view === 'customer'){ const c = getCustomer(state.customerId); title.textContent = c ? c.name : 'عميل'; mainEl().innerHTML = c ? viewCustomer(c) : viewHome(); }
  window.scrollTo(0, 0);
  nativeSync();
}

function viewHome(){
  const t = totals();
  const m = moneyTotals();
  const soon = upcoming(Number(DB.settings.reminderDays) || 2);
  let html = '';
  html += '<div class="hero">'
    + '<div class="hero-label">إجمالي اللي ليك عند الناس</div>'
    + '<div class="hero-value">' + fmt(t.owed) + ' <small>ج.م</small></div>'
    + '<div class="hero-sub"><span>متأخر: <b>' + fmt(t.late) + '</b> ج.م</span><span>عملاء: <b>' + t.customers + '</b></span><span>الخزنة: <b>' + fmt(m.cash) + '</b></span></div>'
    + '</div>';
  html += workingCard();
  html += cashShortfallHtml();
  if(!moneyTotals().hasBase){
    html += '<div class="notice"><b>الخزنة مش مظبوطة لسه.</b> لما تخلص تدخيل العملاء، اكتب الفلوس اللي معاك فعلاً مرة واحدة، وبعدها كل قسط تقبضه بيتزود في الخزنة لوحده.<br><button class="btn ghost block" data-action="set-cash" style="margin-top:8px">ظبط رصيد الخزنة</button></div>';
  }

  if(soon.length){
    const names = soon.slice(0, 3).map(x => esc(x.customer.name) + ' (' + fmt(x.row.unpaid) + ')').join('، ');
    html += '<div class="notice"><b>مستحق خلال ' + (Number(DB.settings.reminderDays) || 2) + ' يوم: ' + soon.length + ' قسط</b>' + names + (soon.length > 3 ? ' وغيرهم' : '') + '</div>';
  }

  html += '<div class="search-row">'
    + '<button class="btn primary" data-action="go-customers" style="flex:1">العملاء (' + t.customers + ')</button>'
    + '<button class="btn ghost" data-action="go-month" style="flex:1">مستحق الشهر</button>'
    + '</div>';

  const late = lateItems().slice(0, 5);
  if(late.length){
    html += '<div class="section-title">متأخرين</div>';
    late.forEach(x => {
      html += '<button class="card" data-action="open-customer" data-id="' + x.customer.id + '">'
        + '<div class="cust-top"><span class="cust-name">' + esc(x.customer.name) + '</span><span class="badge">' + fmt(x.row.unpaid) + ' ج.م</span></div>'
        + '<div class="cust-line">' + esc(x.deal.item || 'صفقة') + ' — كان المفروض ' + dLabel(x.row.due) + '</div>'
        + '</button>';
    });
  }else{
    html += '<div class="empty"><span class="big">👍</span>مفيش حد متأخر.</div>';
  }
  html += '<button class="btn ghost block" data-action="new-customer" style="margin-top:6px">+ عميل جديد</button>';
  return html;
}

function customerTouchMs(c){
  if(!c) return 0;
  if(num(c.updatedAt) > 0) return num(c.updatedAt);
  const t = Date.parse(c.createdAt || '');
  return isNaN(t) ? 0 : t;
}
function touchCustomer(cid){
  const c = getCustomer(cid);
  if(!c) return;
  c.updatedAt = Date.now();
}
function viewCustomers(){
  const q = state.query.trim().toLowerCase();
  const list = DB.customers
    .filter(c => !q || (c.name || '').toLowerCase().includes(q) || (c.phone || '').includes(q))
    .slice()
    .sort((a, b) => customerTouchMs(b) - customerTouchMs(a));
  let html = '<div class="search-row"><input id="searchBox" type="search" placeholder="دوّر على عميل بالاسم أو الرقم" value="' + esc(state.query) + '"><button class="btn primary" data-action="new-customer">+ عميل</button></div>';
  if(!DB.customers.length){
    html += '<div class="empty"><span class="big">🧾</span>لسه مفيش عملاء.<br>اضغط «+ عميل» وابدأ تسجل أول واحد.</div>';
    return html;
  }
  if(!list.length){
    html += '<div class="empty">مفيش عميل بالاسم ده.</div>';
    return html;
  }
  html += '<div class="section-title">العملاء (' + list.length + ')</div>';
  list.forEach(c => {
    const sm = customerSummary(c.id);
    let badge = '';
    if(sm.late > 0) badge = '<span class="badge">متأخر ' + fmt(sm.late) + '</span>';
    else if(sm.remaining === 0 && sm.deals) badge = '<span class="badge green">خلص</span>';
    const nextTxt = sm.nextDue ? ('الجاي: ' + dLabel(sm.nextDue.due) + ' — ' + fmt(sm.nextDue.amount) + ' ج.م') : (sm.deals ? 'مفيش أقساط جاية' : 'مفيش صفقات لسه');
    html += '<button class="card" data-action="open-customer" data-id="' + c.id + '">'
      + '<div class="cust-top"><span class="cust-name">' + esc(c.name) + '</span>' + badge + '</div>'
      + '<div class="cust-line">عليه: <b>' + fmt(sm.remaining) + '</b> ج.م</div>'
      + '<div class="cust-line">' + nextTxt + '</div>'
      + '</button>';
  });
  return html;
}

function customerStatementText(c){
  const s = customerSummary(c.id);
  const ds = dealsOf(c.id);
  const lines = [];
  lines.push('كشف حساب — ' + (c.name || ''));
  lines.push(dLabel(todayISO()));
  lines.push('');
  if(!ds.length) lines.push('مفيش صفقات مسجلة.');
  ds.forEach(function(d, i){
    const paid = r2(num(d.down) + paidOf(d.id));
    const rem = dealRemaining(d);
    const rows = dealRows(d);
    const next = rows.find(function(r){ return r.status !== 'paid'; });
    const lateRows = rows.filter(function(r){ return r.status === 'late'; });
    lines.push((i + 1) + ') ' + (d.item || 'صفقة'));
    lines.push('الإجمالي ' + fmt(d.total) + ' ج.م • دفعت ' + fmt(paid) + ' ج.م • الباقي ' + fmt(rem) + ' ج.م');
    if(next) lines.push('الجاي: ' + dLabel(next.due) + ' — ' + fmt(next.unpaid) + ' ج.م');
    if(lateRows.length){
      const la = lateRows.reduce(function(a, r){ return a + r.unpaid; }, 0);
      lines.push('متأخر: ' + fmt(la) + ' ج.م من يوم ' + dLabel(lateRows[0].due));
    }
    lines.push('');
  });
  lines.push('الباقي عليك كله: ' + fmt(s.remaining) + ' ج.م');
  if(s.late > 0) lines.push('منه متأخر: ' + fmt(s.late) + ' ج.م');
  lines.push('');
  lines.push('— محمود عبدالله');
  return lines.join('\n');
}
function lateReminderText(x){
  const lateDays = Math.abs(daysBetween(todayISO(), x.row.due));
  return 'مساء الخير ' + (x.customer.name || '') + '،\n'
    + 'تذكير بسيط بقسط ' + (x.deal.item || 'صفقة') + ': ' + fmt(x.row.unpaid) + ' ج.م، '
    + 'كان المفروض يوم ' + dLabel(x.row.due) + ' (فات ' + lateDays + ' يوم).\n'
    + 'لو دفعت حاجة قولّي عشان أظبط الحساب.\n'
    + '— محمود عبدالله';
}
function waSend(phone, text){
  return waLink(phone) + '?text=' + encodeURIComponent(text);
}
function customerDetailsText(c){
  const s = customerSummary(c.id);
  const ds = dealsOf(c.id);
  const items = ds.map(function(d){ return d.item; }).filter(Boolean);
  const total = ds.reduce(function(a, d){ return a + num(d.total); }, 0);
  const down = ds.reduce(function(a, d){ return a + num(d.down); }, 0);
  const paid = ds.reduce(function(a, d){ return a + paidOf(d.id); }, 0);
  const lines = [];
  lines.push('أقساطي — محمود عبدالله');
  lines.push('العميل: ' + (c.name || ''));
  if(items.length) lines.push('الصنف: ' + items.join(' + '));
  if(total > 0) lines.push('السعر النهائي: ' + fmt(total) + ' ج.م');
  if(down + paid > 0) lines.push('المدفوع: ' + fmt(down + paid) + ' ج.م');
  lines.push('المتبقي: ' + fmt(s.remaining) + ' ج.م');
  if(s.late > 0) lines.push('متأخر: ' + fmt(s.late) + ' ج.م');
  if(s.nextDue) lines.push('القسط الجاي: ' + fmt(s.nextDue.amount) + ' ج.م يوم ' + dLabel(s.nextDue.due));
  else if(!ds.length) lines.push('مفيش صفقات مسجلة.');
  else lines.push('خلص كل الأقساط.');
  return lines.join('\n');
}
function copyFallback(txt){
  const ta = document.createElement('textarea');
  ta.value = txt;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '0';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus(); ta.select();
  let ok = false;
  try{ ok = document.execCommand('copy'); }catch(e){ ok = false; }
  document.body.removeChild(ta);
  if(ok) alert('اتنسخت — تقدر تلصقها في واتساب أو فيسبوك.');
  else alert('مش عارف أنسخ لوحدي. الكلام اللي تبعته:\n\n' + txt);
}
function copyText(txt){
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(function(){
      alert('اتنسخت — تقدر تلصقها في واتساب أو فيسبوك.');
    }).catch(function(){ copyFallback(txt); });
  } else copyFallback(txt);
}
function shareText(txt){
  if(navigator.share){
    navigator.share({ text: txt }).catch(function(){});
  } else copyText(txt);
}
function viewCustomer(c){
  const s = customerSummary(c.id);
  const ds = dealsOf(c.id);
  let html = '<button class="btn ghost" data-action="go-home" style="margin-bottom:12px">‹ كل العملاء</button>';
  html += '<div class="card">'
    + '<div class="cust-top"><span class="cust-name" style="font-size:19px">' + esc(c.name) + '</span>' + (s.late > 0 ? '<span class="badge">متأخر ' + fmt(s.late) + '</span>' : '') + '</div>'
    + (c.phone ? '<div class="cust-line">📞 <a class="link" href="tel:' + esc(c.phone) + '">' + esc(c.phone) + '</a></div>' : '')

    + '<div class="contact-row">'
    + (c.phone ? '<a class="btn ghost" href="' + esc(waSend(c.phone, customerStatementText(c))) + '" target="_blank" rel="noopener">كشف الحساب على واتساب</a>' : '')
    + '<button class="btn ghost" data-action="edit-customer" data-id="' + c.id + '">تعديل البيانات</button>'
    + '</div>'
    + '<div class="money-row">'
    + '<div class="money-box hi"><div class="k">الباقي عليه</div><div class="v">' + fmt(s.remaining) + '</div></div>'
    + '<div class="money-box red"><div class="k">متأخر</div><div class="v">' + fmt(s.late) + '</div></div>'
    + '</div>'
    + '<button class="btn primary block" data-action="cust-copy" data-id="' + c.id + '" style="margin-top:10px">انسخ التفاصيل</button>'
    + '<button class="btn ghost block" data-action="cust-share" data-id="' + c.id + '" style="margin-top:8px">مشاركة</button>'
    + '</div>'
    + '<div class="card">'
    + '<div class="cust-top"><span class="cust-name" style="font-size:16px">ملاحظات</span><button class="mini go" data-action="add-note" data-id="' + c.id + '">+ إضافة</button></div>'
    + '<div style="white-space:pre-wrap;font-size:15px;margin-top:8px;line-height:1.8">' + (c.note ? esc(c.note) : '<span class="tiny">مفيش ملاحظات لسه.</span>') + '</div>'
    + '</div>';

  html += '<div class="section-title">الصفقات (' + ds.length + ')</div>';
  if(!ds.length){
    html += '<div class="empty">مفيش صفقات للعميل ده لسه.</div>';
  }
  ds.forEach(d => {
    html += dealCard(d);
  });
  html += '<button class="btn primary block" data-action="new-deal" data-cid="' + c.id + '" style="margin-top:10px">+ صفقة جديدة</button>';
  return html;
}

function warnBox(d, rows){
  const sumInst = r2(rows.reduce(function(a, r){ return a + num(r.amount); }, 0));
  const wantSum = r2(num(d.base) > 0 ? num(d.base) : (num(d.total) - num(d.down)));
  const gap = r2(sumInst - wantSum);
  if(Math.abs(gap) <= 0.5) return '';
  return '<div class="warn-box">⚠️ الأقساط مش مطابقة: مجموع الأقساط ' + fmt2(sumInst) + ' ج.م • المفروض ' + fmt2(wantSum) + ' ج.م • الفرق ' + (gap > 0 ? '+' : '−') + fmt2(Math.abs(gap)) + ' ج.م<br>غالبًا ده من «تعديل القسط» لما بتغيّر قيمة قسط بنفسك. الأرقام دي مش بتتصلح لوحدها — راجع القسط اللي عدّلته.</div>';
}

function dealCard(d){
  const rows = dealRows(d);
  const paid = r2(num(d.down) + paidOf(d.id));
  const remaining = dealRemaining(d);
  const pct = num(d.total) > 0 ? Math.min(100, Math.round((paid / num(d.total)) * 100)) : 0;
  const next = rows.find(r => r.status !== 'paid');
  let html = '<div class="card">'
    + '<div class="deal-head"><div><div class="deal-item">' + esc(d.item || 'صفقة') + '</div>'
    + '<div class="deal-meta">' + (d.createdAt ? dLabel(d.createdAt) : '') + (next ? ' • الجاي ' + dLabel(next.due) : ' • خلصت') + '</div></div>'
    + '<button class="mini ghost" data-action="deal-menu" data-id="' + d.id + '">⋯</button></div>'
    + '<div class="money-row">'
    + '<div class="money-box"><div class="k">الإجمالي</div><div class="v">' + fmt(d.total) + '</div></div>'
    + '<div class="money-box"><div class="k">مدفوع</div><div class="v">' + fmt(paid) + '</div></div>'
    + '<div class="money-box hi"><div class="k">الباقي</div><div class="v">' + fmt(remaining) + '</div></div>'
    + '</div>'
    + '<div class="progress"><i style="width:' + pct + '%"></i></div>'
    + warnBox(d, rows)
    + '<div class="deal-meta" style="margin-top:6px">سعر الشراء ' + fmt(d.buy) + (num(d.sell) > 0 ? ' • سعر البيع ' + fmt(d.sell) : '') + (num(d.myMargin) > 0 ? ' • مكسبي ' + fmt(d.myMargin) : '') + ' • مقدم ' + fmt(d.down)
    + (num(d.buy) > 0 ? ' • الباقي ' + fmt(r2(num(d.buy) - num(d.down))) : '')
    + (num(d.buy) > 0 ? ' • ربح ' + (num(d.rate) || 0) + '% على ' + (num(d.months) || rows.length) + ' شهر (تعادل ' + (num(d.annualEq) || 0) + '% سنوي)' : '')
    + ' • ' + rows.length + ' قسط' + (d.paidFromCustomer ? ' • اتدفع من فلوس العميل' : '') + '</div>';

  rows.forEach((r, ri) => {
    const done = r.status === 'paid';
    const cls = done ? 'paid' : r.status === 'late' ? 'late' : '';
    const paidBit = r.partial ? ('وصل ' + fmt2(r.paidPart) + ' — باقي ' + fmt2(r.unpaid)) : '';
    const label = r.status === 'late' ? ('متأخر ' + Math.abs(daysBetween(todayISO(), r.due)) + ' يوم' + (paidBit ? ' • ' + paidBit : '')) : paidBit;
    html += '<div class="inst ' + cls + '">'
      + '<div class="inst-date" style="flex:0 0 86px;line-height:1.35"><b style="color:var(--text);font-size:14px">القسط ' + (ri + 1) + '</b><br><span style="font-size:12px">' + dmLabel(r.due) + '</span></div>'
      + '<div class="inst-amt">' + fmt2(r.amount) + ' ج.م' + (label ? '<br><span class="tiny">' + label + '</span>' : '') + '</div>'
      + '<div class="inst-actions">'
      + '<button class="wsl ' + (done ? 'on' : (r.partial ? 'part' : 'off')) + '" data-action="toggle-inst" data-deal="' + d.id + '" data-inst="' + r.id + '">' + (done ? 'وصل' : 'لسه') + '</button>'
      + '<button class="mini ghost" data-action="edit-inst" data-deal="' + d.id + '" data-inst="' + r.id + '">✎</button>'
      + '</div></div>';
  });
  html += '<button class="btn ghost block" data-action="pay-deal" data-id="' + d.id + '" style="margin-top:10px">تسجيل دفعة</button>';
  html += '</div>';
  return html;
}

function totalRealizedProfit(){ return realizedProfit('2000-01-01', todayISO()); }
function profitWithdrawn(){ return (DB.withdrawals || []).reduce((a, x) => a + num(x.amount), 0); }
function partnerPaidTotal(){ return (DB.settlements || []).reduce((a, x) => a + num(x.amount), 0); }
function partnerUnpaidTotal(){
  return r2((DB.partners || []).reduce((a, p) => a + partnerDue(p), 0));
}
function profitAvailable(){
  const v = partnershipModel();
  return r2(v.hisShare + v.takesTotal - profitWithdrawn());
}
function withdrawLimit(){
  const m = moneyTotals();
  return Math.max(0, Math.min(profitAvailable(), m.cash));
}

/* ====== بضاعة الدكان ====== */
function stockCost(x){ return r2(num(x.buy) + num(x.extra)); }
function stockValue(){ return Math.round((DB.stock || []).reduce((a, x) => a + stockCost(x) * num(x.qty), 0)); }
function cashSalesTotal(){ return r2((DB.cashSales || []).reduce((a, x) => a + num(x.price), 0)); }
function cashSalesProfit(){ return r2((DB.cashSales || []).reduce((a, x) => a + num(x.profit), 0)); }
function openAdvancesTotal(){
  return r2((DB.advances || []).filter(x => !x.returned).reduce((a, x) => a + num(x.amount), 0));
}
function workingMoney(){
  const m = moneyTotals();
  const st = stockValue();
  const adv = openAdvancesTotal();
  const owed = m.owed;
  return { cash: m.cash, stock: st, advances: adv, owed: owed, total: r2(m.cash + st + adv + owed) };
}
function cashShortfallHtml(){
  const m = moneyTotals();
  if(num(m.cash) >= 0) return '';
  const adv = openAdvancesTotal();
  const w = workingMoney();
  return '<div class="notice" style="border-right:4px solid #c0392b">'
    + '<b>الخزنة بالسالب (' + fmt(m.cash) + ' ج.م) — وده مش خطأ.</b><br>'
    + 'سببها إن السلف اللي بره (' + fmt(adv) + ' ج.م) أكتر من الكاش اللي في إيدك. الفلوس مش ضايعة، هي مع الناس وهترجع. '
    + 'فلوسك كلها = الخزنة + عند الناس + الدكان + السلف = <b>' + fmt(w.total) + '</b> ج.م. '
    + 'ولو سلفة منهم مش هترجع خلاص، امسحها من تاب «سلف» عشان الأرقام تفضل صح.'
    + '</div>';
}
function workingCard(){
  const w = workingMoney();
  return '<div class="card">'
    + '<div class="cust-top"><span class="cust-name" style="font-size:16px">فلوسك كلها</span><span class="badge soft">الخزنة + عند الناس + الدكان + السلف</span></div>'
    + '<div class="money-row">'
    + '<div class="money-box"><div class="k">الخزنة (كاش)</div><div class="v">' + fmt(w.cash) + '</div></div>'
    + '<div class="money-box"><div class="k">عند الناس (أقساط لسه)</div><div class="v">' + fmt(w.owed) + '</div></div>'
    + '</div>'
    + '<div class="money-row">'
    + '<div class="money-box"><div class="k">بضاعة الدكان</div><div class="v">' + fmt(w.stock) + '</div></div>'
    + '<div class="money-box"><div class="k">السلف (بره وترجع)</div><div class="v">' + fmt(w.advances) + '</div></div>'
    + '</div>'
    + '<div class="money-row">'
    + '<div class="money-box hi" style="flex:1"><div class="k">الإجمالي</div><div class="v" style="font-size:19px">' + fmt(w.total) + '</div></div>'
    + '</div>'
    + '<div class="tiny" style="margin-top:8px">الإجمالي = الخزنة + عند الناس + بضاعة الدكان + السلف. لما تقبض قسط، الفلوس بتنتقل من «عند الناس» للخزنة، والإجمالي بيفضل زي ما هو. ولما تسلف حد، بتنتقل من الخزنة للسلف، برضه من غير ما الإجمالي يتغير.</div>'
    + '</div>';
}
function stockCount(){ return (DB.stock || []).reduce((a, x) => a + num(x.qty), 0); }

function viewStock(){
  const items = (DB.stock || []).slice().sort((a, b) => num(b.qty) - num(a.qty));
  let html = '<div class="hero"><div class="hero-label">قيمة البضاعة في الدكان</div>'
    + '<div class="hero-value">' + fmt(stockValue()) + ' <small>ج.م</small></div>'
    + '<div class="hero-sub"><span>عدد القطع: <b>' + stockCount() + '</b></span><span>أصناف: <b>' + items.length + '</b></span></div>'
    + '</div>';
  html += workingCard();
  html += '<div class="notice">الدكان <b>للمعلومة بس</b>: تعرف المنتج بيتجاب بكام ويتباع بكام، وتبلّغ السعر لأي حد يسألك. مش داخل في حساب الأرباح ولا في نصيب أصحاب المال ولا في الخزنة.<br>دوس «بيع» واختار كاش ولا تقسيط واكتب السعر اللي اتفقت عليه — الكمية تنقص لوحدها. التقسيط بيفتح صفقة على العميل (دي بتحسب عادي)، والكاش بيتسجل هنا للمعلومة.</div>';
  html += '<button class="btn primary block" data-action="new-stock" style="margin-bottom:12px">+ صنف جديد</button>';
  if(!items.length){
    html += '<div class="empty"><span class="big">🏬</span>مفيش بضاعة مسجلة.</div>';
    return html;
  }
  const cs = (DB.cashSales || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  if(cs.length){
    html += '<div class="section-title">بيع كاش (للمعلومة — مش داخل في الخزنة)</div>';
    cs.slice(0, 12).forEach(s2 => {
      html += '<div class="pay-row"><span>' + dLabel(s2.date) + ' — ' + esc(s2.name) + (num(s2.qty) > 1 ? ' ×' + num(s2.qty) : '') + '</span>'
        + '<span><b>' + fmt(s2.price) + '</b> ج.م <span class="tiny">(مكسب ' + fmt(s2.profit) + ')</span> '
        + '<button class="mini ghost" data-action="del-cash-sale" data-id="' + s2.id + '">✕</button></span></div>';
    });
  }
  items.forEach(x => {
    const qty = num(x.qty);
    const total = r2(stockCost(x) * qty);
    html += '<div class="card">'
      + '<div class="cust-top"><span class="cust-name">' + esc(x.name) + '</span>'
      + (qty <= 0 ? '<span class="badge">خلص</span>' : '<span class="badge soft">' + qty + ' قطعة</span>') + '</div>'
      + '<div class="money-row">'
      + '<div class="money-box"><div class="k">شراء + مصاريف</div><div class="v">' + fmt(x.buy) + (num(x.extra) > 0 ? ' + ' + fmt(x.extra) : '') + '</div></div>'
      + '<div class="money-box"><div class="k">التكلفة</div><div class="v">' + fmt(stockCost(x)) + '</div></div>'
      + '<div class="money-box hi"><div class="k">البيع المبدئي</div><div class="v">' + (num(x.sell) > 0 ? fmt(x.sell) : '—') + '</div></div>'
      + '</div>'
      + '<div class="cust-line" style="margin-top:6px">' + qty + ' × ' + fmt(stockCost(x)) + ' = <b>' + fmt(total) + '</b> ج.م مركونة في الصنف ده'
      + (num(x.sell) > 0 ? ' • مكسب القطعة لو بيع بالمبدئي ' + fmt(r2(num(x.sell) - stockCost(x))) : '') + '</div>'
      + (x.note ? '<div class="cust-line" style="margin-top:6px">' + esc(x.note) + '</div>' : '')
      + '<div class="sheet-actions" style="margin-top:10px">'
      + '<button class="btn primary" data-action="sell-stock" data-id="' + x.id + '">بيع</button>'
      + '<button class="btn ghost" data-action="edit-stock" data-id="' + x.id + '">تعديل</button>'
      + '</div></div>';
  });
  return html;
}

function stockSheet(id){
  const x = id ? (DB.stock || []).find(y => y.id === id) : null;
  openSheet('<h2>' + (x ? 'تعديل صنف' : 'صنف جديد في الدكان') + '</h2>'
    + '<form id="fStock">'
    + '<div class="field"><label>اسم الصنف</label><input id="stName" required value="' + esc(x ? x.name : '') + '" placeholder="مثال: بوتاجاز 5 شعله"></div>'
    + '<div class="field-row">'
    + '<div class="field"><label>سعر الشراء</label><input id="stBuy" type="number" inputmode="decimal" step="0.01" value="' + (x ? x.buy : '') + '" placeholder="0"></div>'
    + '<div class="field"><label>مصاريف نقل/بنزين</label><input id="stExtra" type="number" inputmode="decimal" step="0.01" value="' + (x ? (num(x.extra) > 0 ? x.extra : '') : '') + '" placeholder="0"></div>'
    + '</div>'
    + '<div class="field-row">'
    + '<div class="field"><label>سعر البيع المبدئي</label><input id="stSell" type="number" inputmode="decimal" step="0.01" value="' + (x ? (num(x.sell) > 0 ? x.sell : '') : '') + '" placeholder="اقتراح بس"></div>'
    + '<div class="field"><label>الكمية</label><input id="stQty" type="number" inputmode="numeric" min="0" value="' + (x ? x.qty : 1) + '"></div>'
    + '</div>'
    + '<div class="hint">سعر البيع ده اقتراح بس — السعر النهائي بتكتبه وقت البيع. التكلفة = سعر الشراء + المصاريف.</div>'
    + '<div class="field"><label>ملاحظة (اختياري)</label><input id="stNote" value="' + esc(x ? x.note : '') + '" placeholder="مثال: في المخزن فوق"></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div>'
    + (x ? '<button type="button" class="btn danger block" data-action="del-stock" data-id="' + x.id + '" style="margin-top:8px">حذف الصنف</button>' : '')
    + '</form>');
  document.getElementById('fStock').addEventListener('submit', ev => {
    ev.preventDefault();
    const name = document.getElementById('stName').value.trim();
    if(!name) return;
    const data = {
      name: name,
      buy: r2(num(document.getElementById('stBuy').value)),
      extra: r2(num(document.getElementById('stExtra').value)),
      sell: r2(num(document.getElementById('stSell').value)),
      qty: Math.max(0, Math.round(num(document.getElementById('stQty').value))),
      note: document.getElementById('stNote').value.trim()
    };
    if(x) Object.assign(x, data);
    else DB.stock.push(Object.assign({ id: uid(), addedAt: todayISO(), sales: [] }, data));
    saveDB(); closeSheet(); render();
  });
}

function sellStockSheet(id){
  const x = (DB.stock || []).find(y => y.id === id);
  if(!x) return;
  if(num(x.qty) <= 0){ alert('الصنف ده خلص من الدكان'); return; }
  const opts = DB.customers.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'))
    .map(c => '<option value="' + c.id + '">' + esc(c.name) + (c.phone ? ' — ' + esc(c.phone) : '') + '</option>').join('');
  const cost = stockCost(x);
  openSheet('<h2>بيع — ' + esc(x.name) + '</h2>'
    + '<form id="fSell">'
    + '<div class="hint" style="margin-bottom:8px">المتاح: <b>' + num(x.qty) + '</b> قطعة • تكلفتك للقطعة: <b>' + fmt(cost) + '</b> ج.م</div>'
    + '<div class="field-row">'
    + '<button type="button" id="slCash" class="btn primary" style="flex:1">كاش</button>'
    + '<button type="button" id="slInst" class="btn ghost" style="flex:1">تقسيط</button>'
    + '</div>'
    + '<div class="field-row">'
    + '<div class="field"><label>الكمية</label><input id="slQty" type="number" inputmode="numeric" min="1" max="' + num(x.qty) + '" value="1"></div>'
    + '<div class="field"><label>السعر للقطعة (اللي اتفقت عليه)</label><input id="slPrice" type="number" inputmode="decimal" step="0.01" value="' + (num(x.sell) > 0 ? num(x.sell) : '') + '" placeholder="0"></div>'
    + '</div>'
    + '<div class="field"><label>العميل</label><select id="slCust"><option value="">— بدون عميل —</option>' + opts + '</select></div>'
    + '<div class="field"><label>اسم عميل جديد (لو مش موجود فوق)</label><input id="slName" placeholder="اسم العميل"></div>'
    + '<div id="slInstBox">'
    + '<div class="field-row">'
    + '<div class="field"><label>المقدم</label><input id="slDown" type="number" inputmode="decimal" step="0.01" value="0"></div>'
    + '<div class="field"><label>عدد الأقساط</label><input id="slCount" type="number" inputmode="numeric" min="1" value="6"></div>'
    + '</div>'
    + '<div class="field-row">'
    + '<div class="field"><label>كل كام شهر</label><input id="slEvery" type="number" inputmode="numeric" min="1" value="1"></div>'
    + '<div class="field"><label>تاريخ أول قسط</label><input id="slFirst" type="date" value="' + addMonths(todayISO(), 1) + '"></div>'
    + '</div>'
    + '</div>'
    + '<div class="notice" id="slSum" style="margin:10px 0"></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit" id="slGo">تم البيع</button></div>'
    + '</form>');
  const el = id => document.getElementById(id);
  let mode = 'cash';
  const paint = () => {
    el('slCash').className = 'btn ' + (mode === 'cash' ? 'primary' : 'ghost');
    el('slInst').className = 'btn ' + (mode === 'inst' ? 'primary' : 'ghost');
    el('slInstBox').style.display = mode === 'inst' ? '' : 'none';
    el('slGo').textContent = mode === 'inst' ? 'تم البيع بالتقسيط' : 'تم البيع كاش';
  };
  const calc = () => {
    const q = Math.max(1, Math.round(num(el('slQty').value) || 1));
    const unit = r2(num(el('slPrice').value));
    const price = r2(unit * q);
    const c = r2(cost * q);
    let html = 'التكلفة <b>' + fmt(c) + '</b> • البيع <b>' + fmt(price) + '</b> • مكسبك <b>' + fmt(r2(price - c)) + '</b> ج.م';
    if(mode === 'inst'){
      const down = r2(num(el('slDown').value));
      const n = Math.max(1, Math.round(num(el('slCount').value) || 1));
      const rem = Math.max(0, r2(price - down));
      const amt = r2(rem / n);
      html += '<br>الباقي بعد المقدم <b>' + fmt(rem) + '</b> على ' + n + ' قسط = <b>' + fmt(amt) + '</b> ج.م في الشهر';
    }
    el('slSum').innerHTML = html;
  };
  el('slCash').addEventListener('click', () => { mode = 'cash'; paint(); calc(); });
  el('slInst').addEventListener('click', () => { mode = 'inst'; paint(); calc(); });
  ['slQty', 'slPrice', 'slDown', 'slCount', 'slEvery'].forEach(k => el(k).addEventListener('input', calc));
  paint(); calc();
  el('fSell').addEventListener('submit', ev => {
    ev.preventDefault();
    const q = Math.max(1, Math.round(num(el('slQty').value) || 1));
    if(q > num(x.qty)){ alert('الكمية أكبر من اللي في الدكان (' + num(x.qty) + ')'); return; }
    const unit = r2(num(el('slPrice').value));
    if(unit <= 0){ alert('اكتب السعر اللي اتفقت عليه'); return; }
    const price = r2(unit * q);
    const c = r2(cost * q);
    let cid = el('slCust').value;
    const newName = el('slName').value.trim();
    if(!cid && newName){
      const nc = { id: uid(), name: newName, phone: '', note: '', createdAt: todayISO() };
      DB.customers.push(nc); cid = nc.id;
    }
    const sale = { id: uid(), stockId: x.id, name: x.name, qty: q, date: todayISO(), type: mode, price: price, cost: c, customerId: cid || '' };
    if(mode === 'inst'){
      if(!cid){ alert('اختار العميل أو اكتب اسمه'); return; }
      const down = r2(num(el('slDown').value));
      const n = Math.max(1, Math.round(num(el('slCount').value) || 1));
      const every = Math.max(1, Math.round(num(el('slEvery').value) || 1));
      const months = n * every;
      const firstDue = el('slFirst').value || addMonths(todayISO(), 1);
      const rem = Math.max(0, r2(price - down));
      const base = r2(rem / n);
      const insts = [];
      let acc = 0;
      for(let k = 0; k < n; k++){
        const amt = k === n - 1 ? r2(rem - acc) : base;
        acc = r2(acc + amt);
        insts.push({ id: uid(), due: addMonths(firstDue, k * every), amount: amt });
      }
      const rate = c > 0 ? r2((price - c) / c * 100) : 0;
      const deal = {
        id: uid(), createdAtMs: Date.now(), customerId: cid, item: x.name + (q > 1 ? ' ×' + q : ''),
        buy: c, sell: price, down: down, profitPct: rate, months: months, rate: rate,
        annualEq: r2(rate * 12 / months), base: rem, total: price,
        installments: insts, createdAt: todayISO(), stockId: x.id, agreed: true
      };
      const marginUnit = num(x.sell) > 0 ? r2(num(x.sell) - cost) : 0;
      if(marginUnit > 0) deal.myMargin = r2(marginUnit * q);
      DB.deals.push(deal);
      touchCustomer(cid);
      sale.dealId = deal.id;
    }else{
      sale.profit = r2(price - c);
      DB.cashSales.push(sale);
    }
    x.qty = num(x.qty) - q;
    x.sales = x.sales || [];
    x.sales.push(sale);
    saveDB(); closeSheet(); render();
  });
}

function advDueInfo(x){
  const due = x && x.dueDate;
  if(!due) return { label: 'مفيش تاريخ رجوع', cls: '', days: null };
  const d = daysBetween(todayISO(), due);
  if(d < 0) return { label: 'متأخر ' + Math.abs(d) + ' يوم', cls: 'red', days: d };
  if(d === 0) return { label: 'المفروض يرجع النهاردة', cls: 'amber', days: 0 };
  return { label: 'باقي ' + d + ' يوم — ' + dLabel(due), cls: '', days: d };
}
function viewAdvances(){
  const advs = DB.advances || [];
  const open = advs.filter(x => !x.returned).slice().sort((a, b) => {
    const da = a.dueDate || '9999-12-31', db = b.dueDate || '9999-12-31';
    return da < db ? -1 : da > db ? 1 : 0;
  });
  const closed = advs.filter(x => x.returned);
  const openTotal = open.reduce((a, x) => a + num(x.amount), 0);
  const lateAdv = open.filter(x => x.dueDate && x.dueDate < todayISO());
  const lateAdvTotal = lateAdv.reduce((a, x) => a + num(x.amount), 0);
  let html = '<div class="hero"><div class="hero-label">السلف اللي عليك</div>'
    + '<div class="hero-value">' + fmt(openTotal) + ' <small>ج.م</small></div>'
    + '<div class="hero-sub"><span>سلف مفتوحة: <b>' + open.length + '</b></span><span>اترجعت: <b>' + closed.length + '</b></span>'
    + (lateAdvTotal > 0 ? '<span>متأخر: <b>' + fmt(lateAdvTotal) + '</b> ج.م</span>' : '') + '</div>'
    + '</div>';
  html += '<div class="notice">السلفة بتتخصم من الخزنة، ويفضل مذكّر بيه لحد ما تدوس «رجعت» فيرجع المبلغ للخزنة.</div>';
  html += '<button class="btn primary block" data-action="new-adv" style="margin-bottom:12px">+ سلفة جديدة</button>';
  if(!open.length){
    html += '<div class="empty"><span class="big">💵</span>مفيش سلف مفتوحة.</div>';
  }
  open.forEach(x => {
    const di = advDueInfo(x);
    html += '<div class="card"><div class="cust-top"><span class="cust-name">' + (x.person ? esc(x.person) + ' — ' : '') + fmt(x.amount) + ' ج.م</span>'
      + (di.cls ? '<span class="badge">' + di.label + '</span>' : '<button class="mini go" data-action="return-adv" data-id="' + x.id + '">رجعت</button>') + '</div>'
      + '<div class="cust-line">' + dLabel(x.date) + (x.note ? ' — ' + esc(x.note) : '') + ' • لسه عليك'
      + (di.cls ? '' : ' • ' + di.label) + '</div>'
      + (di.cls ? '<div class="sheet-actions" style="margin-top:8px"><button class="mini go" data-action="return-adv" data-id="' + x.id + '">رجعت</button>'
        + '<button class="mini ghost" data-action="edit-adv-due" data-id="' + x.id + '">تغيير التاريخ</button></div>' : '')
      + '</div>';
  });
  if(closed.length){
    html += '<div class="section-title">سلف رجعت</div>';
    closed.slice().reverse().forEach(x => {
      html += '<div class="pay-row"><span>' + (x.person ? esc(x.person) + ' — ' : '') + dLabel(x.date) + (x.note ? ' — ' + esc(x.note) : '') + '</span><span><b>' + fmt(x.amount) + '</b> ج.م <span class="tiny">(رجعت ' + dLabel(x.returnedDate || x.date) + ')</span></span></div>';
    });
  }
  return html;
}

function viewCash(){
  const t = totals();
  const m = moneyTotals();
  let html = '<div class="hero">'
    + '<div class="hero-label">الخزنة — نقدي في البيت</div>'
    + '<div class="hero-value">' + fmt(m.cash) + ' <small>ج.م</small></div>'
    + '<div class="hero-sub"><span>محصّل: <b>' + fmt(m.collected) + '</b></span><span>مشتريات: <b>' + fmt(m.purchases) + '</b></span><span>عند الناس: <b>' + fmt(m.owed) + '</b></span></div>'
    + '</div>';
  if(!m.hasBase){
    html += '<div class="notice"><b>الخزنة لسه مش مظبوطة.</b> دوس «ظبط رصيد الخزنة» واكتب الفلوس اللي معاك فعلاً، وبعدها الأقساط اللي هتقبضها بتتزود لوحدها.</div>';
  }
  html += cashShortfallHtml();
  html += workingCard();
  html += '<div class="card">'
    + '<div class="money-row" style="margin-top:0">'
    + '<div class="money-box hi"><div class="k">الباقي عند العملاء</div><div class="v">' + fmt(m.owed) + '</div></div>'
    + '<div class="money-box"><div class="k">إجمالي المحصّل</div><div class="v">' + fmt(m.collected) + '</div></div>'
    + '</div>'
    + '<div class="money-row">'
    + '<div class="money-box"><div class="k">الرصيد اللي ظبطته</div><div class="v">' + (m.hasBase ? fmt(m.base) : '—') + '</div></div>'
    + '<div class="money-box red"><div class="k">فلوس الأجهزة (شراء)</div><div class="v">' + fmt(m.purchases) + '</div></div>'
    + '</div>'

    + '<button class="btn primary block" data-action="set-cash" style="margin-top:10px">ظبط رصيد الخزنة</button>'
    + '</div>';
  html += '<div class="card">'
    + '<div class="cust-top"><span class="cust-name" style="font-size:16px">الحساب</span></div>'
    + '<div class="tiny" style="margin-top:6px;line-height:1.9">الخزنة = الرصيد اللي ظبطته' + (m.hasBase ? ' (' + fmt(m.base) + ')' : '') + ' + كل قسط قبضته بعد كده − أي مشتريات أو سلف أو سحب بعد كده. الأقساط اللي علمت عليها «وصل» قبل ما تظبط الرصيد بتفضل في سجل العميل بس، ومش بتزيد الخزنة.</div>'
    + '<div class="tiny" style="margin-top:8px">عملاء: <b>' + t.customers + '</b> • صفقات: <b>' + DB.deals.length + '</b> • متأخر: <b>' + fmt(t.late) + '</b> ج.م</div>'
    + '</div>';
  const realized = totalRealizedProfit();
  const avail = withdrawLimit();
  const partnersDue = partnerUnpaidTotal();
  const wds = (DB.withdrawals || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  html += '<div class="card">'
    + '<div class="cust-top"><span class="cust-name" style="font-size:16px">أرباحي</span>'
    + '<button class="mini go" data-action="withdraw-profit">سحب أرباح</button></div>'
    + '<div class="money-row">'
    + '<div class="money-box"><div class="k">الربح المتحقق</div><div class="v">' + fmt(realized) + '</div></div>'
    + '<div class="money-box"><div class="k">اتسحب</div><div class="v">' + fmt(profitWithdrawn()) + '</div></div>'
    + '<div class="money-box hi"><div class="k">متاح للسحب</div><div class="v">' + fmt(avail) + '</div></div>'
    + '</div>'
    + '<div class="tiny" style="margin-top:8px;line-height:1.8">المتاح = الربح المتحقق − نصيب أصحاب المال (المستحق + اللي اتصرف) − اللي سحبته، وبحد أقصى اللي في الخزنة (' + fmt(m.cash) + ' ج.م). رأس المال مش داخل في الحساب ومش بيتلمس.<br>نصيب أصحاب المال بيتحسب على الربح <b>بعد</b> ما يتخصم «مكسبي أنا» اللي بتكتبه في الصفقة. لو مكتبتهوش، الربح كله بيتقسم.</div>'
    + (partnersDue > 0 ? '<div class="tiny" style="margin-top:4px">نصيب أصحاب المال المستحق لسه: <b>' + fmt(partnersDue) + '</b> ج.م (محجوز ومش متاح للسحب)</div>' : '')
    + (wds.length ? '<div class="section-title" style="margin:10px 0 4px">سحوبات سابقة</div>' + wds.slice(0, 8).map(x => '<div class="pay-row"><span>' + dLabel(x.date) + (x.note ? ' — ' + esc(x.note) : '') + '</span><span><b>' + fmt(x.amount) + '</b> ج.م <button class="mini ghost" data-action="del-withdraw" data-id="' + x.id + '">✕</button></span></div>').join('') : '')
    + '</div>';
  const advs = DB.advances || [];
  const open = advs.filter(x => !x.returned);
  const closed = advs.filter(x => x.returned);
  html += '<div class="section-title">السلف (' + open.length + ' مفتوحة)</div>';
  if(!open.length){
    html += '<div class="empty" style="padding:12px">مفيش سلف مفتوحة.</div>';
  }
  open.forEach(x => {
    const di = advDueInfo(x);
    html += '<div class="card"><div class="cust-top"><span class="cust-name">' + (x.person ? esc(x.person) + ' — ' : '') + fmt(x.amount) + ' ج.م</span>'
      + '<button class="mini go" data-action="return-adv" data-id="' + x.id + '">رجعت</button></div>'
      + '<div class="cust-line">' + dLabel(x.date) + (x.note ? ' — ' + esc(x.note) : '') + ' • لسه عليك • ' + di.label + '</div></div>';
  });
  html += '<button class="btn ghost block" data-action="new-adv">+ سلفة جديدة</button>';
  if(closed.length){
    html += '<div class="section-title">سلف رجعت</div>';
    closed.slice().reverse().forEach(x => {
      html += '<div class="pay-row"><span>' + (x.person ? esc(x.person) + ' — ' : '') + dLabel(x.date) + (x.note ? ' — ' + esc(x.note) : '') + '</span><span><b>' + fmt(x.amount) + '</b> ج.م <span class="tiny">(رجعت ' + dLabel(x.returnedDate || x.date) + ')</span></span></div>';
    });
  }
  return html;
}

/* ====== طلبات قبل الشراء ====== */
function orderPaid(o){ return (o.payments || []).reduce((a, p) => a + num(p.amount), 0); }
function orderRemaining(o){ return Math.max(0, r2(num(o.price) - orderPaid(o))); }
function activeOrders(){ return (DB.orders || []).filter(o => !o.converted); }

function viewOrders(){
  const act = activeOrders();
  const done = (DB.orders || []).filter(o => o.converted);
  const totalIn = act.reduce((a, o) => a + orderPaid(o), 0);
  let html = '<div class="hero"><div class="hero-label">فلوس محصّلة قبل الشراء</div>'
    + '<div class="hero-value">' + fmt(totalIn) + ' <small>ج.م</small></div>'
    + '<div class="hero-sub"><span>طلبات شغالة: <b>' + act.length + '</b></span><span>جاهزة للشراء: <b>' + act.filter(o => orderRemaining(o) <= 0).length + '</b></span></div>'
    + '</div>';
  html += '<div class="notice">الفلوس دي مش داخلة في الخزنة ولا في «الباقي عند العملاء». أول ما تدوس «اشتريت» الطلب بيتحول لصفقة تقسيط، واللي اتدفع بيبقى مقدم.</div>';
  html += '<button class="btn primary block" data-action="new-order" style="margin-bottom:12px">+ طلب جديد</button>';
  if(!act.length){
    html += '<div class="empty"><span class="big">🛒</span>مفيش طلبات قبل الشراء.</div>';
  }
  act.forEach(o => {
    const c = getCustomer(o.customerId);
    const paid = orderPaid(o), rem = orderRemaining(o);
    const pct = num(o.price) > 0 ? Math.min(100, Math.round((paid / num(o.price)) * 100)) : 0;
    html += '<div class="card">'
      + '<div class="cust-top"><span class="cust-name">' + esc(c ? c.name : 'عميل') + '</span>'
      + (rem <= 0 ? '<span class="badge green">جاهز للشراء</span>' : '<span class="badge soft">ناقص ' + fmt(rem) + '</span>') + '</div>'
      + '<div class="cust-line">' + esc(o.item || 'صنف') + '</div>'
      + '<div class="money-row">'
      + '<div class="money-box"><div class="k">سعر الشراء</div><div class="v">' + fmt(o.price) + '</div></div>'
      + '<div class="money-box"><div class="k">اتحصّل</div><div class="v">' + fmt(paid) + '</div></div>'
      + '<div class="money-box hi"><div class="k">ناقص</div><div class="v">' + fmt(rem) + '</div></div>'
      + '</div>'
      + '<div class="progress"><i style="width:' + pct + '%"></i></div>';
    (o.payments || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1)).forEach(pp => {
      html += '<div class="pay-row"><span>' + dLabel(pp.date) + '</span><span><b>' + fmt(pp.amount) + '</b> ج.م <button class="mini ghost" data-action="del-order-pay" data-order="' + o.id + '" data-id="' + pp.id + '">✕</button></span></div>';
    });
    html += '<div class="sheet-actions" style="margin-top:10px">'
      + '<button class="btn ghost" data-action="order-pay" data-id="' + o.id + '">+ دفعة</button>'
      + '<button class="btn primary" data-action="order-buy" data-id="' + o.id + '">اشتريت</button>'
      + '</div>'
      + '<button class="mini ghost" data-action="del-order" data-id="' + o.id + '" style="margin-top:8px">حذف الطلب</button>'
      + '</div>';
  });
  if(done.length){
    html += '<div class="section-title">اتحولت لصفقة</div>';
    done.slice().reverse().forEach(o => {
      const c = getCustomer(o.customerId);
      html += '<div class="pay-row"><span>' + esc(c ? c.name : 'عميل') + ' — ' + esc(o.item || 'صنف') + '</span><span><b>' + fmt(orderPaid(o)) + '</b> ج.م مقدم</span></div>';
    });
  }
  return html;
}

function orderSheet(){
  const opts = DB.customers.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
  openSheet('<h2>طلب قبل الشراء</h2>'
    + '<form id="fOrder">'
    + '<div class="field"><label>العميل</label><select id="oCustomer"><option value="">— عميل جديد —</option>' + opts + '</select></div>'
    + '<div class="field"><label>اسم العميل الجديد (لو مش موجود فوق)</label><input id="oNewName" placeholder="اسم العميل"></div>'
    + '<div class="field"><label>الصنف</label><input id="oItem" required placeholder="مثال: ثلاجة"></div>'
    + '<div class="field"><label>سعر الشراء</label><input id="oPrice" type="number" inputmode="decimal" step="0.01" required placeholder="0"></div>'
    + '<div class="hint">الفلوس اللي هتحصّلها من الطلب ده مش بتتحسب في الخزنة لحد ما تشتري.</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ الطلب</button></div>'
    + '</form>');
  document.getElementById('fOrder').addEventListener('submit', ev => {
    ev.preventDefault();
    let cid = document.getElementById('oCustomer').value;
    const newName = document.getElementById('oNewName').value.trim();
    if(!cid && newName){
      const nc = { id: uid(), name: newName, phone: '', note: '', createdAt: todayISO() };
      DB.customers.push(nc); cid = nc.id;
    }
    if(!cid){ alert('اختار عميل أو اكتب اسم عميل جديد'); return; }
    const price = r2(num(document.getElementById('oPrice').value));
    if(price <= 0){ alert('اكتب سعر الشراء'); return; }
    DB.orders.push({ id: uid(), customerId: cid, item: document.getElementById('oItem').value.trim(), price: price, payments: [], createdAt: todayISO(), converted: false });
    saveDB(); closeSheet(); render();
  });
}

function orderPaySheet(orderId){
  const o = (DB.orders || []).find(x => x.id === orderId);
  if(!o) return;
  openSheet('<h2>دفعة على الطلب</h2>'
    + '<form id="fOPay">'
    + '<div class="field"><label>المبلغ</label><input id="opAmt" type="number" inputmode="decimal" step="0.01" value="' + (orderRemaining(o) > 0 ? Math.round(orderRemaining(o)) : '') + '" required></div>'
    + '<div class="field"><label>التاريخ</label><input id="opDate" type="date" value="' + todayISO() + '"></div>'
    + '<div class="hint">اتحصّل لحد دلوقتي: ' + fmt(orderPaid(o)) + ' من ' + fmt(o.price) + ' ج.م</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ الدفعة</button></div>'
    + '</form>');
  document.getElementById('fOPay').addEventListener('submit', ev => {
    ev.preventDefault();
    const amt = r2(num(document.getElementById('opAmt').value));
    if(amt <= 0) return;
    o.payments.push({ id: uid(), amount: amt, date: document.getElementById('opDate').value || todayISO() });
    saveDB(); closeSheet(); render();
  });
}

function orderBuySheet(orderId){
  const o = (DB.orders || []).find(x => x.id === orderId);
  if(!o) return;
  const paid = orderPaid(o);
  const defPct = (DB.settings.profitPct === 0 || DB.settings.profitPct) ? Number(DB.settings.profitPct) : 30;
  openSheet('<h2>اشتريت — تحويل لصفقة</h2>'
    + '<form id="fBuy">'
    + '<div class="hint" style="margin-bottom:8px">' + esc(o.item || 'صنف') + ' — سعر الشراء ' + fmt(o.price) + ' ج.م • اتدفع من العميل ' + fmt(paid) + ' ج.م (هيبقى مقدم)</div>'
    + '<div class="field"><label>نسبة الربح % (على الباقي)</label>'
    + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'
    + '<button type="button" class="pctbtn" data-pct="15">15%</button>'
    + '<button type="button" class="pctbtn" data-pct="20">20%</button>'
    + '<button type="button" class="pctbtn" data-pct="30">30%</button>'
    + '<button type="button" class="pctbtn" data-pct="35">35%</button>'
    + '<input id="bPct" type="number" inputmode="decimal" step="0.1" value="' + defPct + '" style="flex:1;min-width:90px">'
    + '</div></div>'
    + '<div class="field-row">'
    + '<div class="field"><label>عدد الأقساط</label><input id="bCount" type="number" inputmode="numeric" min="1" value="6"></div>'
    + '<div class="field"><label>كل كام شهر</label><input id="bEvery" type="number" inputmode="numeric" min="1" value="1"></div>'
    + '</div>'
    + '<div class="field"><label>تاريخ أول قسط</label><input id="bFirst" type="date" value="' + addMonths(todayISO(), 1) + '"></div>'
    + '<div class="notice" id="bCalc"></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">تحويل لصفقة</button></div>'
    + '</form>');
  const el = id => document.getElementById(id);
  const calc = () => {
    const pct = num(el('bPct').value);
    const n = Math.max(1, Math.round(num(el('bCount').value) || 1));
    const every = Math.max(1, Math.round(num(el('bEvery').value) || 1));
    const months = n * every;
    const rem = Math.max(0, r2(num(o.price) - paid));
    const profit = r2(rem * pct / 100);
    const base = r2(rem + profit);
    const amt = r2(base / n);
    el('bCalc').innerHTML = 'الباقي ' + fmt(rem) + ' + ربح ' + pct + '% (' + fmt(profit) + ') = <b>' + fmt(base) + '</b> ج.م على ' + n + ' قسط<br>القسط: <b>' + fmt(amt) + '</b> ج.م • تعادل ' + r2(pct * 12 / months) + '% سنوي';
    return { pct: pct, n: n, every: every, months: months, rem: rem, base: base, amt: amt };
  };
  ['bPct', 'bCount', 'bEvery'].forEach(id => el(id).addEventListener('input', calc));
  const btns = Array.prototype.slice.call(document.querySelectorAll('.pctbtn'));
  const paint = () => { const cur = String(num(el('bPct').value)); btns.forEach(b => { const on = String(b.dataset.pct) === cur; b.style.background = on ? '#0f766e' : '#fff'; b.style.color = on ? '#fff' : '#12211f'; b.style.borderColor = on ? '#0f766e' : '#e3e8e7'; b.style.fontWeight = '800'; }); };
  btns.forEach(b => {
    b.style.cssText += ';flex:0 0 auto;padding:10px 14px;border-radius:14px;border:1px solid #e3e8e7;font-size:16px;cursor:pointer';
    b.addEventListener('click', function(){ el('bPct').value = b.dataset.pct; paint(); calc(); });
  });
  el('bPct').addEventListener('input', paint);
  paint(); calc();
  el('fBuy').addEventListener('submit', ev => {
    ev.preventDefault();
    const c = calc();
    const firstDue = el('bFirst').value || addMonths(todayISO(), 1);
    const insts = [];
    let acc = 0;
    for(let i = 0; i < c.n; i++){
      const amt = i === c.n - 1 ? r2(c.base - acc) : c.amt;
      acc = r2(acc + amt);
      insts.push({ id: uid(), due: addMonths(firstDue, i * c.every), amount: amt });
    }
    DB.deals.push({
      id: uid(), createdAtMs: Date.now(), customerId: o.customerId, item: o.item, buy: r2(num(o.price)), down: r2(paid),
      profitPct: c.pct, months: c.months, rate: c.pct, annualEq: r2(c.pct * 12 / c.months),
      base: c.base, total: r2(paid + c.base), installments: insts, createdAt: todayISO(),
      paidFromCustomer: true
    });
    o.converted = true; o.convertedAt = todayISO();
    saveDB(); closeSheet(); state.view = 'orders'; render();
  });
}

/* ====== أصحاب المال ====== */
function realizedProfit(fromISO, toISO){
  let total = 0;
  DB.deals.forEach(d => {
    const dealTotal = num(d.total);
    const dealProfit = r2(dealTotal - num(d.buy));
    if(dealTotal <= 0) return;
    const created = d.createdAt || '';
    if(created >= fromISO && created <= toISO) total += dealProfit * (num(d.down) / dealTotal);
    paymentsOf(d.id).forEach(p => {
      if((p.date || '') >= fromISO && (p.date || '') <= toISO) total += dealProfit * (num(p.amount) / dealTotal);
    });
  });
  return r2(total);
}
/* مكسبي أنا اللي بيتخصم قبل قسمة الربح مع أصحاب المال */
function dealMargin(d){
  const dealTotal = num(d.total);
  const dealProfit = r2(dealTotal - num(d.buy));
  if(dealProfit <= 0) return 0;
  return Math.min(dealProfit, Math.max(0, r2(num(d.myMargin))));
}
function realizedMargin(fromISO, toISO){
  let total = 0;
  DB.deals.forEach(d => {
    const dealTotal = num(d.total);
    const m = dealMargin(d);
    if(dealTotal <= 0 || m <= 0) return;
    const created = d.createdAt || '';
    if(created >= fromISO && created <= toISO) total += m * (num(d.down) / dealTotal);
    paymentsOf(d.id).forEach(p => {
      if((p.date || '') >= fromISO && (p.date || '') <= toISO) total += m * (num(p.amount) / dealTotal);
    });
  });
  return r2(total);
}
function shareableProfit(fromISO, toISO){
  return r2(realizedProfit(fromISO, toISO) - realizedMargin(fromISO, toISO));
}
function partnerMonths(p){
  return monthsBetween(p.cycleStart || todayISO(), todayISO());
}
function partnerDue(p){
  const v = partnershipModel();
  const row = v.rows.find(function(r){ return r.id === p.id; });
  if(!row) return 0;
  const paid = r2((DB.settlements || []).filter(function(x){ return x.partnerId === p.id && (x.cycleStart || '') === v.cycleFrom; }).reduce(function(a, x){ return a + num(x.amount); }, 0));
  return Math.max(0, r2(row.share - row.take - paid));
}
function partnerNextCycle(p){
  return addMonths(p.cycleStart || todayISO(), 6);
}
function lastSettlement(p){
  const list = (DB.settlements || []).filter(x => x.partnerId === p.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  return list[0] || null;
}



/* ====== دورات الشراكة ====== */
const PARTNER_CYCLE_FLOOR = '2027-01-01';
function partnerCycleStart(){
  const v = DB.settings.partnerCycleStart;
  if(v && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v) > PARTNER_CYCLE_FLOOR ? String(v) : PARTNER_CYCLE_FLOOR;
  return PARTNER_CYCLE_FLOOR;
}
function addDaysISO(iso, n){
  const d = parseISO(iso) || new Date();
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function partnerCycleEnd(){
  return addDaysISO(addMonths(partnerCycleStart(), 6), -1);
}
function partnerCycleLabel(){
  return dLabel(partnerCycleStart()) + ' — ' + dLabel(partnerCycleEnd());
}
function partnerCycleActive(){
  return todayISO() >= partnerCycleStart();
}

/* ====== الشراكة: قسمة الربح ====== */
function partnershipModel(){
  const m = moneyTotals();
  const ps = DB.partners || [];
  const pct = num(DB.settings.partnerTakePct);
  const partnersCapital = r2(ps.reduce((a, p) => a + num(p.amount), 0));
  const cycleFrom = partnerCycleStart();
  const cycleTo = partnerCycleEnd();
  const cycleActive = partnerCycleActive();
  const cycleToEff = cycleTo < todayISO() ? cycleTo : todayISO();
  const shareable = cycleActive ? r2(shareableProfit(cycleFrom, cycleToEff)) : 0;
  const totalProfit = cycleActive ? r2(realizedProfit(cycleFrom, cycleToEff)) : 0;
  const allTimeProfit = r2(totalRealizedProfit());
  const stockV = r2(stockValue());
  const totalMoney = r2(num(m.cash) + num(m.owed) + stockV + num(m.advances));
  const derived = r2(totalMoney - partnersCapital - allTimeProfit);
  const isSet = !!num(DB.settings.hisCapitalAt);
  const hisCapital = isSet ? r2(num(DB.settings.hisCapital)) : derived;
  const allCapital = r2(partnersCapital + hisCapital);
  const rows = ps.map(function(p){
    const cap = r2(num(p.amount));
    const share = allCapital > 0 ? r2(shareable * cap / allCapital) : 0;
    const take = share > 0 ? r2(share * pct / 100) : 0;
    return { id: p.id, name: p.name, capital: cap, share: share, take: take, final: r2(cap + share - take) };
  });
  const hisShare = allCapital > 0 ? r2(shareable * hisCapital / allCapital) : 0;
  const takesTotal = r2(rows.reduce((a, r) => a + r.take, 0));
  return {
    pct: pct, partnersCapital: partnersCapital, shareable: shareable, totalProfit: totalProfit,
    cycleFrom: cycleFrom, cycleTo: cycleTo, cycleActive: cycleActive, allTimeProfit: allTimeProfit,
    stockV: stockV, totalMoney: totalMoney, derived: derived, hisCapital: hisCapital, isSet: isSet,
    allCapital: allCapital, rows: rows, hisShare: hisShare, takesTotal: takesTotal,
    hisTotal: r2(hisCapital + hisShare + takesTotal)
  };
}
function partnershipSheet(){
  const v = partnershipModel();
  const loss = v.shareable < 0;
  let html = '<h2>الشراكة — قسمة الربح</h2>'
    + '<div class="notice" style="margin-bottom:8px">الدورة: <b>' + partnerCycleLabel() + '</b>' + (v.cycleActive ? '' : '<br><b>الدورة لسه مابدأتش</b> — الربح هيبدأ يتحسب من ' + dLabel(v.cycleFrom) + '. أي ربح قبل كده اتصفّى ومش بيدخل في الحساب.') + '</div>'
    + '<div class="hint" style="margin-bottom:8px">الربح اللي بيتقسم هو الربح بعد ما بتاخد «مكسبي أنا». بيتقسم على أصحاب الفلوس بالنسبة لفلوس كل واحد، وإنت بتاخد نسبة من نصيب كل شريك.</div>'
    + '<form id="fPship">'
    + '<div class="field"><label>النسبة اللي بتاخدها من نصيب كل شريك %</label><input id="psPct" type="number" inputmode="decimal" step="0.1" value="' + (v.pct || '') + '" placeholder="مثال: 33.3"></div>'
    + '<div class="field"><label>رأس مالك إنت (رقم محفوط — عدله لو غلط)</label><input id="psCap" type="number" inputmode="decimal" step="0.01" value="' + v.hisCapital + '"></div>'
    + '<div class="hint">المحسوب تلقائي: ' + fmt(v.derived) + ' ج.م (الفلوس في الشغل − فلوس الشركاء − الربح). الرقم ده بيتثبت مرة واحدة ومش بيتغير لما تسحب أو تصرف مع شريك.</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">احفظ واحسب</button></div>'
    + '</form>'
    + (v.cycleActive ? '<button type="button" class="btn primary block" data-action="settle-cycle" style="margin-top:8px">تصفية الدورة</button>' : '')
    + '<div class="warn-box" style="margin-top:10px">الأرقام دي من نفس الحساب اللي كارت الشريك في «المال» بيقرأ منه. التصفية نفسها بتتعمل من كارت الشريك.</div>'
    + '<div class="card" style="margin-top:10px">'
    + '<div class="cust-top"><span class="cust-name" style="font-size:16px">الأرقام اللي الحساب اتبنى عليها</span></div>'
    + '<div class="cust-line">الفلوس في الشغل: <b>' + fmt(v.totalMoney) + '</b> ج.م (خزنة + عند الناس + دكان + سلف)</div>'
    + '<div class="cust-line">فلوس الشركاء: <b>' + fmt(v.partnersCapital) + '</b> ج.م</div>'
    + '<div class="cust-line">الربح المتحقق: <b>' + fmt(v.totalProfit) + '</b> ج.م</div>'
    + '<div class="cust-line">الربح اللي بيتقسم (بعد مكسبك): <b>' + fmt(v.shareable) + '</b> ج.م</div>'
    + '<div class="cust-line">رأس مالك إنت: <b>' + fmt(v.hisCapital) + '</b> ج.م' + (v.isSet ? '' : ' <span class="tiny">(لسه محسوب تلقائي — احفظه عشان يتثبت)</span>') + '</div>'
    + '</div>';
  if(loss){
    html += '<div class="card"><div class="cust-top"><span class="cust-name" style="color:var(--red)">خسارة ' + fmt(Math.abs(v.shareable)) + ' ج.م</div></div>'
      + '<div class="cust-line">مفيش ربح يتقسم الفترة دي. الخسارة بتتحمل على رأس المال بنفس النسب، ومحدش بياخد حاجة.</div></div>';
  }
  if(!v.rows.length){
    html += '<div class="empty">مفيش أصحاب مال مسجلين.</div>';
  } else {
    html += '<div class="section-title">كل شريك</div>';
    v.rows.forEach(function(r){
      html += '<div class="card">'
        + '<div class="cust-top"><span class="cust-name">' + esc(r.name) + '</span><span class="badge soft">' + fmt(r.capital) + ' ج.م</span></div>'
        + '<div class="money-row">'
        + '<div class="money-box"><div class="k">نصيبه من الربح</div><div class="v">' + fmt(r.share) + '</div></div>'
        + '<div class="money-box"><div class="k">بتاخد منه</div><div class="v">' + fmt(r.take) + '</div></div>'
        + '<div class="money-box hi"><div class="k">يبقى له</div><div class="v">' + fmt(r.final) + '</div></div>'
        + '</div>'
        + '<div class="cust-line" style="margin-top:6px">المستحق له دلوقتي (نفس رقم كارته في «المال»): <b>' + fmt(partnerDue({ id: r.id })) + '</b> ج.م</div>'
        + '</div>';
    });
  }
  html += '<div class="card">'
    + '<div class="cust-top"><span class="cust-name">إنت</span></div>'
    + '<div class="cust-line">رأس مالك: <b>' + fmt(v.hisCapital) + '</b> ج.م</div>'
    + '<div class="cust-line">نصيبك من الربح: <b>' + fmt(v.hisShare) + '</b> ج.م</div>'
    + '<div class="cust-line">اللي بتاخده من الشركاء: <b>' + fmt(v.takesTotal) + '</b> ج.م</div>'
    + '<div class="money-row"><div class="money-box hi"><div class="k">إجمالي حقك</div><div class="v">' + fmt(v.hisTotal) + '</div></div></div>'
    + '</div>';
  openSheet(html);
  document.getElementById('fPship').addEventListener('submit', function(ev){
    ev.preventDefault();
    const pctEl = document.getElementById('psPct'), capEl = document.getElementById('psCap');
    DB.settings.partnerTakePct = Math.max(0, Math.min(100, r2(num(pctEl.value))));
    const cap = r2(num(capEl.value));
    if(capEl.value !== '' && isFinite(cap)){
      DB.settings.hisCapital = cap;
      DB.settings.hisCapitalAt = DB.settings.hisCapitalAt || Date.now();
    }
    saveDB(); closeSheet(); partnershipSheet();
  });
}
function viewPartners(){
  const ps = DB.partners || [];
  const money = ps.reduce((a, p) => a + num(p.amount), 0);
  let html = '<div class="hero"><div class="hero-label">فلوس أصحاب المال</div>'
    + '<div class="hero-value">' + fmt(money) + ' <small>ج.م</small></div>'
    + '<div class="hero-sub"><span>عددهم: <b>' + ps.length + '</b></span><span>التصفية كل ٦ شهور</span></div>'
    + '</div>';
  html += '<div class="card"><div class="cust-top"><span class="cust-name" style="font-size:16px">إزاي بنحسب نصيبه</span></div>'
    + '<div class="tiny" style="margin-top:6px;line-height:1.9">الربح اللي بيتقسم = الربح المتحقق − «مكسبي أنا».<br>'
    + 'بيتقسم على أصحاب الفلوس بالنسبة لفلوس كل واحد.<br>'
    + 'وإنت بتاخد نسبة تحددها من نصيب كل شريك، والباقي بيفضل له.<br>'
    + 'الخسارة بتتحمل على رأس المال، وماتتحسبش صفر.</div></div>';
  html += '<button class="btn primary block" data-action="new-partner" style="margin-bottom:12px">+ صاحب مال جديد</button>'
  html += '<button class="btn ghost block" data-action="partnership" style="margin-bottom:12px">حساب الشراكة — قسمة الربح</button>';
  if(!ps.length){
    html += '<div class="empty"><span class="big">🤝</span>مفيش أصحاب مال مسجلين.</div>';
    return html;
  }
  ps.forEach(p => {
    const due = partnerDue(p);
    const last = lastSettlement(p);
    html += '<div class="card">'
      + '<div class="cust-top"><span class="cust-name">' + esc(p.name) + '</span><span class="badge soft">' + fmt(p.amount) + ' ج.م</span></div>'
      + '<div class="cust-line">فلوسه: <b>' + fmt(p.amount) + '</b> ج.م • الدورة: ' + partnerCycleLabel() + '</div>'
      + '<div class="money-row">'
      + '<div class="money-box hi"><div class="k">المستحق دلوقتي</div><div class="v">' + fmt(due) + '</div></div>'
      + '<div class="money-box"><div class="k">آخر تصفية</div><div class="v">' + (last ? fmt(last.amount) : '—') + '</div></div>'
      + '</div>'
      + '<div class="cust-line" style="margin-top:8px">نهاية الدورة: <b>' + dLabel(partnerCycleEnd()) + '</b>'
      + (last ? ' • آخر تصفية ' + dLabel(last.date) : '') + '</div>'
      + '<div class="sheet-actions" style="margin-top:10px">'
      + '<button class="btn primary" data-action="settle-partner" data-id="' + p.id + '">صرفت</button>'
      + '<button class="btn ghost" data-action="edit-partner" data-id="' + p.id + '">تعديل</button>'
      + '</div></div>';
  });
  const all = (DB.settlements || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  if(all.length){
    html += '<div class="section-title">آخر التصفيات</div>';
    all.forEach(x => {
      const p = (DB.partners || []).find(y => y.id === x.partnerId);
      html += '<div class="pay-row"><span>' + esc(p ? p.name : '') + ' — ' + dLabel(x.date) + '</span><span><b>' + fmt(x.amount) + '</b> ج.م</span></div>';
    });
  }
  return html;
}

function partnerSheet(id){
  const p = id ? (DB.partners || []).find(x => x.id === id) : null;
  openSheet('<h2>' + (p ? 'تعديل صاحب المال' : 'صاحب مال جديد') + '</h2>'
    + '<form id="fPartner">'
    + '<div class="field"><label>الاسم</label><input id="ptName" required value="' + esc(p ? p.name : '') + '"></div>'
    + '<div class="field"><label>المبلغ</label><input id="ptAmount" type="number" inputmode="decimal" step="0.01" value="' + (p ? p.amount : '') + '"></div>'
    + '<div class="hint">النصيب بيتحسب بالنسبة لفلوس كل شريك جوه «حساب الشراكة»، ومفيش نسبة لكل شريك لوحده.</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div>'
    + (p ? '<button type="button" class="btn danger block" data-action="del-partner" data-id="' + p.id + '" style="margin-top:8px">حذف</button>' : '')
    + '</form>');
  document.getElementById('fPartner').addEventListener('submit', ev => {
    ev.preventDefault();
    const name = document.getElementById('ptName').value.trim();
    if(!name) return;
    const data = {
      name: name,
      amount: r2(num(document.getElementById('ptAmount').value))
    };
    if(p) Object.assign(p, data);
    else DB.partners.push(Object.assign({ id: uid() }, data));
    saveDB(); closeSheet(); render();
  });
}

function settleSheet(id){
  const p = (DB.partners || []).find(x => x.id === id);
  if(!p) return;
  const v = partnershipModel();
  const row = v.rows.find(function(r){ return r.id === p.id; });
  if(!v.cycleActive){
    alert('الدورة لسه مابدأتش — مفيش حاجة تتصرف قبل ' + dLabel(v.cycleFrom) + '.');
    return;
  }
  const due = row ? Math.max(0, r2(row.share - row.take)) : 0;
  openSheet('<h2>تصرف — ' + esc(p.name) + '</h2>'
    + '<div class="notice">الدورة: <b>' + partnerCycleLabel() + '</b><br>'
    + 'رأس المال: <b>' + fmt(p.amount) + '</b> ج.م<br>'
    + 'نصيبه من الربح: <b>' + fmt(row ? row.share : 0) + '</b> ج.م<br>'
    + 'اللي بتاخده: <b>' + fmt(row ? row.take : 0) + '</b> ج.م<br>'
    + 'المستحق له دلوقتي: <b>' + fmt(due) + '</b> ج.م</div>'
    + '<form id="fSettle">'
    + '<div class="field"><label>المبلغ اللي هتصرفه</label><input id="stAmt" type="number" inputmode="decimal" step="0.01" value="' + due + '"></div>'
    + '<div class="field"><label>التاريخ</label><input id="stDate" type="date" value="' + todayISO() + '"></div>'
    + '<div class="hint">المبلغ بيتخصم من الخزنة، وبيتسجل على الدورة الحالية. ماتقدرش تصرف أكتر من المستحق.</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">تم الصرف</button></div>'
    + '</form>');
  document.getElementById('fSettle').addEventListener('submit', function(ev){
    ev.preventDefault();
    const amt = r2(num(document.getElementById('stAmt').value));
    if(amt <= 0) return;
    if(amt > due + 0.005){
      alert('المبلغ أكبر من المستحق له في الدورة (' + fmt(due) + ' ج.م).');
      return;
    }
    DB.settlements.push({ id: uid(), createdAtMs: Date.now(), partnerId: p.id, amount: amt, date: document.getElementById('stDate').value || todayISO(), cycleStart: v.cycleFrom, cycleEnd: v.cycleTo, share: row ? row.share : 0, take: row ? row.take : 0 });
    saveDB(); closeSheet(); render();
  });
}

function viewMonth(){
  const mk = state.month;
  const d = parseISO(mk + '-01');
  const items = monthDue(mk);
  const total = items.reduce((s, x) => s + x.row.unpaid, 0);
  let html = '<button class="btn ghost" data-action="go-home" style="margin-bottom:10px">‹ الرئيسية</button>'
    + '<div class="month-nav">'
    + '<button class="btn ghost" data-action="month-prev">‹</button>'
    + '<div class="m">' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + '</div>'
    + '<button class="btn ghost" data-action="month-next">›</button>'
    + '</div>';
  html += '<div class="hero"><div class="hero-label">المستحق في الشهر ده</div><div class="hero-value">' + fmt(total) + ' <small>ج.م</small></div><div class="hero-sub"><span>عدد الأقساط: <b>' + items.length + '</b></span></div></div>';
  if(!items.length){
    html += '<div class="empty"><span class="big">📅</span>مفيش أقساط مستحقة في الشهر ده.</div>';
    return html;
  }
  let lastDay = '';
  items.forEach(x => {
    if(x.row.due !== lastDay){
      lastDay = x.row.due;
      html += '<div class="day-head">' + dFull(x.row.due) + '</div>';
    }
    html += '<button class="card" data-action="open-customer" data-id="' + x.customer.id + '">'
      + '<div class="cust-top"><span class="cust-name">' + esc(x.customer.name) + '</span>'
      + (x.row.late ? '<span class="badge">متأخر</span>' : '<span class="badge soft">مستحق</span>') + '</div>'
      + '<div class="cust-line">' + esc(x.deal.item || 'صفقة') + ' — <b>' + fmt(x.row.unpaid) + '</b> ج.م</div>'
      + '</button>';
  });
  return html;
}

function viewLate(){
  const items = lateItems();
  const total = items.reduce((s, x) => s + x.row.unpaid, 0);
  const byCust = {};
  items.forEach(x => { byCust[x.customer.id] = (byCust[x.customer.id] || 0) + x.row.unpaid; });
  let html = '<div class="hero"><div class="hero-label">إجمالي المتأخرات</div><div class="hero-value">' + fmt(total) + ' <small>ج.م</small></div><div class="hero-sub"><span>أقساط متأخرة: <b>' + items.length + '</b></span><span>عملاء متأخرين: <b>' + Object.keys(byCust).length + '</b></span></div></div>';
  if(!items.length){
    html += '<div class="empty"><span class="big">👍</span>مفيش حد متأخر. كله ماشي في الميعاد.</div>';
    return html;
  }
  html += '<div class="section-title">الأقدم الأول</div>';
  items.forEach(x => {
    const lateDays = Math.abs(daysBetween(todayISO(), x.row.due));
    html += '<div class="card">'
      + '<button data-action="open-customer" data-id="' + x.customer.id + '" style="background:none;border:0;padding:0;width:100%;text-align:right;font:inherit;color:inherit;cursor:pointer">'
      + '<div class="cust-top"><span class="cust-name">' + esc(x.customer.name) + '</span><span class="badge">متأخر ' + lateDays + ' يوم</span></div>'
      + '<div class="cust-line">' + esc(x.deal.item || 'صفقة') + ' — <b>' + fmt(x.row.unpaid) + '</b> ج.م</div>'
      + '<div class="cust-line">كان المفروض: ' + dLabel(x.row.due) + '</div>'
      + '</button>'
      + (x.customer.phone ? '<div style="margin-top:8px"><a class="btn ghost" href="' + esc(waSend(x.customer.phone, lateReminderText(x))) + '" target="_blank" rel="noopener">تذكير على واتساب</a></div>' : '')
      + '</div>';
  });
  return html;
}

/* ====== الشيتات ====== */
/* ====== اختيار رقم من جهات الاتصال ====== */
function contactMode(){
  if(window.Native && window.Native.pickContact) return 'native';
  if(navigator.contacts && typeof navigator.contacts.select === 'function') return 'web';
  return '';
}
function contactBtnHtml(nameId, phoneId){
  if(!contactMode()) return '';
  return '<button type="button" class="pickbtn" data-action="pick-contact" data-name="' + nameId + '" data-phone="' + phoneId + '" aria-label="اختار من جهات الاتصال" title="اختار من جهات الاتصال">'
    + '<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M12 12.2a4.1 4.1 0 1 0 0-8.2 4.1 4.1 0 0 0 0 8.2zm0 1.9c-3.9 0-7 2.2-7 4.9V21h14v-2c0-2.7-3.1-4.9-7-4.9z" fill="currentColor"/><circle cx="19" cy="6" r="3.1" fill="#fff"/><path d="M19 4.4v3.2M17.4 6h3.2" stroke="#0b5c56" stroke-width="1.3" stroke-linecap="round"/></svg>'
    + '</button>';
}
window.onContactPicked = function(res){
  const pending = window.__pickTarget;
  window.__pickTarget = null;
  if(!pending) return;
  if(!res || res.error){
    if(res && res.error === 'denied') alert('التطبيق محتاج إذن جهات الاتصال عشان يجيب الرقم. تقدر تكتبه بإيدك عادي.');
    return;
  }
  const nameEl = document.getElementById(pending.name);
  const phoneEl = document.getElementById(pending.phone);
  if(nameEl && res.name && !nameEl.value.trim()) nameEl.value = res.name;
  if(phoneEl && res.phone){
    phoneEl.value = String(res.phone).replace(/[^\d+]/g, '');
    phoneEl.dispatchEvent(new Event('input', { bubbles: true }));
  }
};
function pickContact(nameId, phoneId){
  const mode = contactMode();
  if(!mode) return;
  window.__pickTarget = { name: nameId, phone: phoneId };
  if(mode === 'native'){
    try{ window.Native.pickContact(); }catch(e){ window.__pickTarget = null; }
    return;
  }
  navigator.contacts.select(['name', 'tel'], { multiple: false }).then(function(list){
    const c = list && list[0];
    if(!c){ window.__pickTarget = null; return; }
    window.onContactPicked({ name: (c.name && c.name[0]) || '', phone: (c.tel && c.tel[0]) || '' });
  }).catch(function(err){
    const nm = String((err && err.name) || '');
    window.onContactPicked({ error: /denied|notallowed|notsupported/i.test(nm) ? 'denied' : 'failed' });
  });
}

function entrySheet(){
  const t = todayISO();
  const defPct = (DB.settings.profitPct === 0 || DB.settings.profitPct) ? Number(DB.settings.profitPct) : 30;
  const durs = [5, 6, 12, 18, 24];
  openSheet('<h2>عميل جديد</h2>'
    + '<form id="fEntry">'
    + '<div class="section-title" style="margin-top:0">بيانات العميل</div>'
    + '<div class="field"><label>الاسم *</label><input id="eName" required placeholder="اسم العميل"></div>'
    + '<div class="field"><label>رقم الهاتف</label><div class="inputrow"><input id="ePhone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx">' + contactBtnHtml('eName', 'ePhone') + '</div></div>'
    + '<div class="section-title">بيانات الصفقة</div>'
    + '<div class="field"><label>الصنف أو نوع المنتج</label><input id="eItem" placeholder="مثال: بوتاجاز / موبايل / ثلاجة"></div>'
    + '<div class="field-row">'
    + '<div class="field"><label>سعر الشراء</label><input id="eBuy" type="number" inputmode="decimal" step="0.01" placeholder="0"></div>'
    + '<div class="field"><label>المقدم</label><input id="eDown" type="number" inputmode="decimal" step="0.01" value="0"></div>'
    + '</div>'
    + '<div class="calc-box" id="eCalc"></div>'
    + '<div class="field"><label>المدة</label><div class="chiprow">'
    + durs.map(function(n){ return '<button type="button" class="chipbtn monthsbtn" data-months="' + n + '">' + (n === 12 ? 'سنة' : n + ' شهور') + '</button>'; }).join('')
    + '</div><input id="eMonths" type="text" inputmode="numeric" pattern="[0-9]*" value="6" placeholder="اكتب عدد الشهور" aria-label="عدد الشهور" style="margin-top:12px">'
    + '<div class="hint">اكتب أي عدد شهور بنفسك — زي 17 أو 13 — أو دوس على زر من فوق.</div></div>'
    + '<div class="field"><label>الإجمالي بعد الفايدة (اكتبه بنفسك لو اتفقت على رقم)</label><input id="eTotal" type="number" inputmode="decimal" step="0.01" placeholder="سيبه فاضي وبيتحسب لوحده"></div>'
    + '<div class="hint">لو كتبت رقم هنا، هو اللي بيتقسم على الشهور بدل الحساب، وهتشوف الفايدة الفعلية تحته. لو مسحته يرجع للحساب العادي.</div>'
    + '<div class="field"><label>نسبة الفايدة</label><div class="chiprow">'
    + [20, 30, 35].map(function(p){ return '<button type="button" class="chipbtn pctbtn2" data-pct="' + p + '">' + p + '%</button>'; }).join('')
    + '</div><input id="ePct" type="number" inputmode="decimal" step="0.1" value="' + defPct + '" style="margin-top:12px" aria-label="نسبة الفايدة">'
    + '<div class="hint">اكتب النسبة بنفسك لو مش من الأزرار (زي 46.09).</div></div>'
    + '<div class="field"><label>تاريخ أول قسط (لازم تكتبه بنفسك)</label><input id="eFirst" type="date" value=""></div>'
    + '<div class="hint">مفيش تاريخ تلقائي — اكتب تاريخ أول قسط، ومش هينفع أحفظ العقد من غير ما تكتبه.</div>'
    + '<div class="section-title">الأقساط</div>'
    + '<div id="eInsts"></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div>'
    + '</form>'
    + '<button type="button" class="btn ghost block" data-action="cust-only" style="margin-top:8px">حفظ العميل بس من غير صفقة</button>');
  const el = id => document.getElementById(id);
  const calc = () => {
    const buy = num(el('eBuy').value);
    const down = num(el('eDown').value);
    const rem = Math.max(0, r2(buy - down));
    const pct = num(el('ePct').value);
    const rawM = String(el('eMonths').value == null ? '' : el('eMonths').value).replace(/[^0-9]/g, '');
    const n = rawM === '' ? 0 : Math.max(1, Math.min(120, Math.round(num(rawM))));
    const profit = r2(rem * pct / 100);
    const rawT = String(el('eTotal').value == null ? '' : el('eTotal').value).replace(/[^0-9.]/g, '');
    const manual = rawT === '' ? 0 : r2(num(rawT));
    const totalAfter = manual > 0 ? manual : r2(rem + profit);
    const each = n > 0 ? r2(totalAfter / n) : 0;
    const rateEff = rem > 0.005 ? r2((totalAfter - rem) / rem * 100) : 0;
    return { buy: buy, down: down, rem: rem, pct: pct, n: n, profit: profit, totalAfter: totalAfter, each: each, manual: manual, rateEff: rateEff };
  };
  const paintChips = () => {
    const n = String(Math.round(num(el('eMonths').value) || 0));
    const p = String(num(el('ePct').value));
    Array.prototype.slice.call(document.querySelectorAll('.monthsbtn')).forEach(function(b){ b.classList.toggle('on', b.dataset.months === n); });
    Array.prototype.slice.call(document.querySelectorAll('.pctbtn2')).forEach(function(b){ b.classList.toggle('on', b.dataset.pct === p); });
  };
  const paintInsts = () => {
    const c = calc();
    const firstDue = el('eFirst').value || addMonths(todayISO(), 1);
    el('eCalc').innerHTML = c.buy > 0
      ? ('الباقي بعد المقدم: <b>' + fmt(c.buy) + ' − ' + fmt(c.down) + ' = ' + fmt(c.rem) + '</b> ج.م<br>'
        + (c.manual > 0
          ? ('الإجمالي اللي كتبته: <b>' + fmt2(c.totalAfter) + '</b> ج.م<br>الفايدة الفعلية: <b>' + c.rateEff + '%</b>')
          : ('الفايدة <b>' + c.pct + '%</b> على الباقي = <b>' + fmt2(c.profit) + '</b> ج.م<br>'
            + 'الإجمالي بعد الفايدة: <b>' + fmt2(c.totalAfter) + '</b> ج.م'))
        + (c.n > 0 ? '<br>القسط الشهري: <b>' + fmt2(c.each) + '</b> ج.م × ' + c.n : ''))
      : 'اكتب سعر الشراء والمقدم عشان الحساب يظهر.';
    if(c.buy > 0 && c.n === 0){
      el('eInsts').innerHTML = '<div class="tiny">اكتب عدد الشهور عشان قايمة الأقساط تظهر.</div>';
      paintChips();
      return;
    }
    let h = '';
    let acc = 0;
    for(let i = 0; i < c.n; i++){
      const amt = i === c.n - 1 ? r2(c.totalAfter - acc) : c.each;
      acc = r2(acc + amt);
      h += '<div class="inst"><div class="inst-date" style="flex:0 0 86px;line-height:1.35"><b style="color:var(--text);font-size:14px">القسط ' + (i + 1) + '</b><br><span style="font-size:12px">' + dmLabel(addMonths(firstDue, i)) + '</span></div>'
        + '<div class="inst-amt">' + fmt2(amt) + ' ج.م</div>'
        + '<span class="wsl off">لسه</span></div>';
    }
    el('eInsts').innerHTML = c.buy > 0 ? h : '<div class="tiny">الأقساط هتظهر أول ما تكتب سعر الشراء.</div>';
    paintChips();
  };
  ['eBuy', 'eDown', 'ePct', 'eMonths', 'eFirst', 'eTotal'].forEach(function(id){ el(id).addEventListener('input', paintInsts); });
  Array.prototype.slice.call(document.querySelectorAll('.monthsbtn')).forEach(function(b){
    b.addEventListener('click', function(){ el('eMonths').value = b.dataset.months; paintInsts(); });
  });
  Array.prototype.slice.call(document.querySelectorAll('.pctbtn2')).forEach(function(b){
    b.addEventListener('click', function(){ el('ePct').value = b.dataset.pct; paintInsts(); });
  });
  paintInsts();
  el('fEntry').addEventListener('submit', function(ev){
    ev.preventDefault();
    const name = el('eName').value.trim();
    if(!name){ return; }
    const c = calc();
    if(c.buy <= 0){ alert('اكتب سعر الشراء الأول'); return; }
    if(c.n === 0){ alert('اكتب عدد الشهور الأول'); return; }
    const firstDate = el('eFirst').value;
    if(!firstDate){ alert('اكتب تاريخ أول قسط — الخانة فاضية ومش هينفع أحفظ العقد من غير تاريخ.'); try { el('eFirst').focus(); } catch(e){} return; }
    if(c.manual > 0 && c.manual < c.rem - 0.005){
      alert('الإجمالي اللي كتبته (' + fmt2(c.manual) + ') أقل من الباقي بعد المقدم (' + fmt2(c.rem) + ' ج.م) — يعني الفايدة بالسالب. راجع الرقم.');
      return;
    }
    const firstDue = firstDate;
    const insts = [];
    let acc = 0;
    for(let i = 0; i < c.n; i++){
      const amt = i === c.n - 1 ? r2(c.totalAfter - acc) : c.each;
      acc = r2(acc + amt);
      insts.push({ id: uid(), due: addMonths(firstDue, i), amount: amt });
    }
    const cust = { id: uid(), name: name, phone: el('ePhone').value.trim(), note: '', createdAt: todayISO() };
    DB.customers.push(cust);
    const dealRec = {
      id: uid(), createdAtMs: Date.now(), customerId: cust.id, item: el('eItem').value.trim(),
      buy: r2(c.buy), down: r2(c.down), profitPct: c.pct, months: c.n, rate: c.pct,
      annualEq: r2(c.pct * 12 / c.n),
      base: c.totalAfter, total: r2(c.down + c.totalAfter), installments: insts, createdAt: todayISO()
    };
    if(c.manual > 0){ dealRec.totalManual = true; dealRec.rateEff = c.rateEff; }
    DB.deals.push(dealRec);
    touchCustomer(cust.id);
    saveDB(); closeSheet();
    state.customerId = cust.id; state.view = 'customer'; render();
  });
}

function customerSheet(id){
  const c = id ? getCustomer(id) : null;
  openSheet('<h2>' + (c ? 'تعديل بيانات العميل' : 'عميل جديد') + '</h2>'
    + '<form id="fCust">'
    + '<div class="field"><label>الاسم *</label><input id="cName" required value="' + esc(c ? c.name : '') + '" placeholder="اسم العميل"></div>'
    + '<div class="field"><label>الموبايل</label><div class="inputrow"><input id="cPhone" type="tel" inputmode="tel" value="' + esc(c ? c.phone : '') + '" placeholder="01xxxxxxxxx">' + contactBtnHtml('cName', 'cPhone') + '</div></div>'
    + '<div class="field"><label>ملاحظات</label><textarea id="cNote" rows="4" placeholder="أي ملاحظات عن العميل">' + esc(c ? c.note : '') + '</textarea></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div>'
    + (c ? '<button type="button" class="btn danger block" data-action="delete-customer" data-id="' + c.id + '" style="margin-top:10px">حذف العميل</button>' : '')
    + '</form>');
  document.getElementById('fCust').addEventListener('submit', ev => {
    ev.preventDefault();
    const name = document.getElementById('cName').value.trim();
    if(!name){ return; }
    const phone = document.getElementById('cPhone').value.trim();
    const note = document.getElementById('cNote').value.trim();
    if(c){ Object.assign(c, { name: name, phone: phone, note: note }); }
    else {
      const nc = { id: uid(), name: name, phone: phone, note: note, createdAt: todayISO() };
      DB.customers.push(nc);
      state.customerId = nc.id;
    }
    saveDB(); closeSheet();
    if(c) render(); else { state.view = 'customer'; render(); }
  });
}

function dealSheet(cid, opts){
  opts = opts || {};
  const t = todayISO();
  const first = addMonths(t, 1);
  const defPct = (DB.settings.profitPct === 0 || DB.settings.profitPct) ? Number(DB.settings.profitPct) : 30;
  openSheet('<h2>' + (opts.stockId ? 'صفقة جديدة — من الدكان' : 'صفقة جديدة') + '</h2>'
    + '<form id="fDeal">'
    + '<div class="field"><label>الحاجة اللي خدها</label><input id="dItem" placeholder="مثال: بوتاجاز / موبايل" required value="' + esc(opts.itemName || '') + '"></div>'
    + '<div class="field-row">'
    + '<div class="field"><label>سعر الشراء (اللي دفعته)</label><input id="dBuy" type="number" inputmode="decimal" step="0.01" placeholder="0" value="' + (num(opts.buy) > 0 ? opts.buy : '') + '"></div>'
    + '<div class="field"><label>المقدم</label><input id="dDown" type="number" inputmode="decimal" step="0.01" value="0"></div>'
    + '</div>'
    + '<div class="field"><label>سعر البيع للعميل (لو بتبيعه أغلى من شرائك)</label><input id="dSell" type="number" inputmode="decimal" step="0.01" placeholder="اختياري" value="' + (num(opts.sell) > 0 ? opts.sell : '') + '"></div>'
    + '<div class="field"><label>مكسبي أنا (بيتخصم قبل القسمة مع أصحاب المال)</label><input id="dMine" type="number" inputmode="decimal" step="0.01" placeholder="0" value="' + (num(opts.myMargin) > 0 ? opts.myMargin : '') + '"></div>'
    + '<div class="field"><label>نسبة الربح % (على الباقي بعد المقدم مباشرة)</label>'
    + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'
    + '<button type="button" class="pctbtn" data-pct="15">15%</button>'
    + '<button type="button" class="pctbtn" data-pct="20">20%</button>'
    + '<button type="button" class="pctbtn" data-pct="30">30%</button>'
    + '<button type="button" class="pctbtn" data-pct="35">35%</button>'
    + '<input id="dPct" type="number" inputmode="decimal" step="0.1" value="' + defPct + '" style="flex:1;min-width:90px" aria-label="نسبة ربح مخصصة">'
    + '</div>'
    + '<div class="hint">اختار 15% أو 20% أو 30% أو 35%، أو اكتب نسبة مخصصة في الخانة.</div>'
    + '</div>'
    + '<div class="field"><label>الإجمالي بعد الفايدة (اكتبه بنفسك لو اتفقت على رقم)</label><input id="dTotal" type="number" inputmode="decimal" step="0.01" placeholder="سيبه فاضي وبيتحسب لوحده"></div>'
    + '<div class="hint">لو كتبت رقم هنا، هو اللي بيتقسم على الشهور بدل الحساب، وهتشوف الفايدة الفعلية تحته. لو مسحته يرجع للحساب العادي.</div>'
    + '<div class="notice" id="dCalc" style="margin:10px 0"></div>'
    + '<div class="field"><label>المدة</label><div class="chiprow">'
    + [5, 6, 12, 18, 24].map(function(n){ return '<button type="button" class="chipbtn durbtn" data-months="' + n + '">' + (n === 12 ? 'سنة' : n + ' شهور') + '</button>'; }).join('')
    + '</div></div>'
    + '<div class="field-row">'
    + '<div class="field"><label>عدد الأقساط</label><input id="dCount" type="number" inputmode="numeric" min="1" value="6"></div>'
    + '<div class="field"><label>كل كام شهر</label><input id="dEvery" type="number" inputmode="numeric" min="1" value="1"></div>'
    + '</div>'
    + '<div class="field-row">'
    + '<div class="field"><label>تاريخ أول قسط (لازم تكتبه بنفسك)</label><input id="dFirst" type="date" value=""></div>'
    + '<div class="field"><label>مبلغ القسط</label><input id="dAmount" type="number" inputmode="decimal" step="0.01" placeholder="بيتحسب لوحده"></div>'
    + '</div>'
    + '<div class="hint">الطريقة: المقدم بيتخصم من سعر الشراء، والنسبة اللي تختارها بتتحسب على الباقي على طول، والناتج بيتقسم على الشهور. تقدر تعدل مبلغ القسط بإيدك، وبعد الحفظ تعدل أي قسط لوحده.</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ الصفقة</button></div>'
    + '</form>');
  const el = id => document.getElementById(id);
  const compute = () => {
    const buy = num(el('dBuy').value);
    const down = num(el('dDown').value);
    const pct = num(el('dPct').value);
    const n = Math.max(1, Math.round(num(el('dCount').value) || 1));
    const every = Math.max(1, Math.round(num(el('dEvery').value) || 1));
    const months = n * every;
    const rate = pct;
    const annualEq = months > 0 ? r2(pct * 12 / months) : pct;
    const sell = num(el('dSell').value);
    const price = sell > 0 ? sell : buy;
    const rem = Math.max(0, r2(price - down));
    const profit = r2(rem * rate / 100);
    const rawT = String(el('dTotal').value == null ? '' : el('dTotal').value).replace(/[^0-9.]/g, '');
    const manual = rawT === '' ? 0 : r2(num(rawT));
    const base = manual > 0 ? manual : r2(rem + profit);
    const rateEff = rem > 0.005 ? r2((base - rem) / rem * 100) : 0;
    const touched = el('dAmount').dataset.touched === '1';
    if(!touched) el('dAmount').value = base > 0 ? String(r2(base / n)) : '';
    const amt = num(el('dAmount').value);
    const total = touched ? r2(down + amt * n) : r2(down + base);
    return { buy: buy, sell: sell, price: price, down: down, pct: pct, n: n, every: every, months: months, rate: rate, annualEq: annualEq, rem: rem, profit: profit, base: base, amt: amt, total: total, touched: touched, manual: manual, rateEff: rateEff };
  };
  const showCalc = () => {
    const c = compute();
    el('dCalc').innerHTML = c.buy > 0
      ? ((c.sell > 0 ? 'سعر البيع <b>' + fmt(c.sell) + '</b> (شرائك ' + fmt(c.buy) + ')' : 'سعر الشراء <b>' + fmt(c.buy) + '</b>') + ' − مقدم <b>' + fmt(c.down) + '</b> = الباقي <b>' + fmt(c.rem) + '</b> ج.م<br>'
        + (c.manual > 0
          ? ('الإجمالي اللي كتبته: <b>' + fmt2(c.base) + '</b> ج.م • الفايدة الفعلية <b>' + c.rateEff + '%</b><br>')
          : ('+ فايدة <b>' + c.rate + '%</b> على الباقي = <b>' + fmt(c.profit) + '</b> ج.م<br>'
            + 'الإجمالي بعد الفايدة: <b>' + fmt(c.base) + '</b> ج.م على ' + c.months + ' شهر<br>'))
        + 'القسط الشهري: <b>' + fmt2(c.amt) + '</b> ج.م × ' + c.n + ' = الإجمالي اللي هيتحصل <b>' + fmt2(c.total) + '</b> ج.م'
        + (c.sell > 0 ? '<br>مكسبك من الصفقة: <b>' + fmt(r2(c.total - c.buy)) + '</b> ج.م' : ''))
      : 'اكتب سعر الشراء والمقدم عشان الحساب يظهر.';
  };
  ['dBuy', 'dSell', 'dDown', 'dPct', 'dCount', 'dEvery', 'dTotal'].forEach(id => el(id).addEventListener('input', showCalc));
  const pctBtns = Array.prototype.slice.call(document.querySelectorAll('.pctbtn'));
  const paintPct = () => {
    const cur = String(num(el('dPct').value));
    pctBtns.forEach(b => {
      const on = String(b.dataset.pct) === cur;
      b.style.background = on ? '#0f766e' : '#ffffff';
      b.style.color = on ? '#ffffff' : '#12211f';
      b.style.borderColor = on ? '#0f766e' : '#e3e8e7';
      b.style.fontWeight = '800';
    });
  };
  pctBtns.forEach(b => {
    b.style.cssText += ';flex:0 0 auto;padding:12px 18px;border-radius:14px;border:1px solid #e3e8e7;font-size:17px;cursor:pointer';
    b.addEventListener('click', function(){
      el('dPct').value = b.dataset.pct;
      paintPct();
      showCalc();
    });
  });
  const durBtns = Array.prototype.slice.call(document.querySelectorAll('.durbtn'));
  const paintDur = () => {
    const nNow = String(Math.round(num(el('dCount').value) || 0));
    const eNow = String(Math.round(num(el('dEvery').value) || 1));
    durBtns.forEach(b => { b.classList.toggle('on', eNow === '1' && b.dataset.months === nNow); });
  };
  durBtns.forEach(b => {
    b.addEventListener('click', function(){ el('dCount').value = b.dataset.months; el('dEvery').value = '1'; paintDur(); showCalc(); });
  });
  el('dCount').addEventListener('input', paintDur);
  el('dEvery').addEventListener('input', paintDur);
  paintDur();
  el('dPct').addEventListener('input', paintPct);
  paintPct();
  el('dAmount').addEventListener('input', ev => { ev.target.dataset.touched = '1'; showCalc(); });
  showCalc();
  el('fDeal').addEventListener('submit', ev => {
    ev.preventDefault();
    const c = compute();
    if(c.buy <= 0){ alert('اكتب سعر الشراء الأول'); return; }
    if(c.manual > 0 && c.manual < c.rem - 0.005){
      alert('الإجمالي اللي كتبته (' + fmt2(c.manual) + ') أقل من الباقي بعد المقدم (' + fmt2(c.rem) + ' ج.م) — يعني الفايدة بالسالب. راجع الرقم.');
      return;
    }
    const every = c.every;
    const firstDate = el('dFirst').value;
    if(!firstDate){ alert('اكتب تاريخ أول قسط — الخانة فاضية ومش هينفع أحفظ الصفقة من غير تاريخ.'); try { el('dFirst').focus(); } catch(e){} return; }
    const firstDue = firstDate;
    const target = c.touched ? r2(c.amt * c.n) : c.base;
    const insts = [];
    let acc = 0;
    for(let i = 0; i < c.n; i++){
      const amt = i === c.n - 1 ? r2(target - acc) : c.amt;
      acc = r2(acc + amt);
      insts.push({ id: uid(), due: addMonths(firstDue, i * every), amount: amt });
    }
    const deal = {
      id: uid(), createdAtMs: Date.now(), customerId: cid, item: el('dItem').value.trim(),
      buy: r2(c.buy), down: r2(c.down), profitPct: c.pct, months: c.months, rate: c.rate, annualEq: c.annualEq,
      base: target, total: r2(c.down + target), installments: insts, createdAt: todayISO()
    };
    if(c.sell > 0) deal.sell = r2(c.sell);
    if(c.manual > 0){ deal.totalManual = true; deal.rateEff = c.rateEff; }
    const myM = r2(num(el('dMine').value));
    if(myM > 0) deal.myMargin = myM;
    if(opts.stockId){
      const st = (DB.stock || []).find(y => y.id === opts.stockId);
      if(st){
        const q = Math.max(1, Math.round(num(opts.qty) || 1));
        if(q > num(st.qty)){ alert('الكمية أكبر من اللي في الدكان (' + num(st.qty) + ')'); return; }
        st.qty = num(st.qty) - q;
        st.sales = st.sales || [];
        st.sales.push({ id: uid(), qty: q, date: todayISO(), dealId: deal.id, customerId: cid });
        deal.stockId = st.id;
      }
    }
    DB.deals.push(deal);
    touchCustomer(cid);
    saveDB(); closeSheet(); render();
  });
}

function withdrawSheet(){
  const avail = withdrawLimit();
  openSheet('<h2>سحب أرباح</h2>'
    + '<form id="fWd">'
    + '<div class="notice">المتاح للسحب دلوقتي: <b>' + fmt(avail) + '</b> ج.م<br>ده أقصى مبلغ يقدر يسحبه: أرباح متحققة، بعد نصيب أصحاب المال، وبحد أقصى اللي في الخزنة. رأس المال مش بيتلمس.</div>'
    + '<div class="field"><label>المبلغ</label><input id="wdAmt" type="number" inputmode="decimal" step="0.01" value="' + (avail > 0 ? avail : '') + '"></div>'
    + '<div class="field"><label>التاريخ</label><input id="wdDate" type="date" value="' + todayISO() + '"></div>'
    + '<div class="field"><label>ملاحظة (اختياري)</label><input id="wdNote" placeholder="مثال: سحبت أرباح الشهر"></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">سحب</button></div>'
    + '</form>');
  document.getElementById('fWd').addEventListener('submit', ev => {
    ev.preventDefault();
    const amt = r2(num(document.getElementById('wdAmt').value));
    if(amt <= 0){ alert('اكتب مبلغ.'); return; }
    if(avail <= 0){ alert('مفيش أرباح متاحة للسحب دلوقتي.'); return; }
    if(amt > avail + 0.009){
      alert('أقصى مبلغ تقدر تسحبه دلوقتي ' + fmt(avail) + ' ج.م. المبلغ أكبر من كده.');
      return;
    }
    DB.withdrawals.push({ id: uid(), createdAtMs: Date.now(), amount: amt, date: document.getElementById('wdDate').value || todayISO(), note: document.getElementById('wdNote').value.trim() });
    saveDB(); closeSheet(); render();
  });
}

function advanceSheet(){
  openSheet('<h2>سلفة جديدة</h2>'
    + '<form id="fAdv">'
    + '<div class="field"><label>اسم اللي خد السلفة *</label><input id="advPerson" required placeholder="اسم الشخص"></div>'
    + '<div class="field"><label>المبلغ</label><input id="advAmt" type="number" inputmode="decimal" step="0.01" required placeholder="0"></div>'
    + '<div class="field"><label>التاريخ</label><input id="advDate" type="date" value="' + todayISO() + '"></div>'
    + '<div class="field"><label>تاريخ الرجوع المتوقع (اختياري)</label><input id="advDue" type="date"></div>'
    + '<div class="field"><label>ملاحظة (اختياري)</label><input id="advNote" placeholder="مثال: خدت فلوس للبيت"></div>'
    + '<div class="hint">المبلغ بيتخصم من الخزنة، ويفضل عليك لحد ما تدوس «رجعت». لو حطيت تاريخ رجوع، التطبيق هيوريك مين مستحق إمتى.</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ السلفة</button></div>'
    + '</form>');
  document.getElementById('fAdv').addEventListener('submit', ev => {
    ev.preventDefault();
    const amt = r2(num(document.getElementById('advAmt').value));
    const person = document.getElementById('advPerson').value.trim();
    if(!person){ alert('اكتب اسم اللي خد السلفة الأول.'); try { document.getElementById('advPerson').focus(); } catch(e){} return; }
    if(amt <= 0) return;
    DB.advances.push({ id: uid(), createdAtMs: Date.now(), person: person, amount: amt, date: document.getElementById('advDate').value || todayISO(), dueDate: document.getElementById('advDue').value || '', note: document.getElementById('advNote').value.trim(), returned: false });
    saveDB(); closeSheet(); render();
  });
}

function cashSheet(){
  const m = moneyTotals();
  openSheet('<h2>رصيد الخزنة</h2>'
    + '<form id="fCash">'
    + '<div class="field"><label>الفلوس اللي معايا فعلاً دلوقتي</label><input id="cashVal" type="number" inputmode="decimal" step="0.01" value="' + (m.hasBase ? m.base : '') + '" placeholder="0"></div>'
    + '<div class="hint">اكتب الكاش اللي في إيدك بجد. من اللحظة دي، كل قسط بتعلم عليه «وصل» بيتزود هنا لوحده، وكل قسط بتلغي «وصل» بتاعه بيتشال. ولو ظبطت الرقم تاني، الرقم الجديد <b>بيستبدل</b> القديم — مش بيتجمع عليه. الرقم ده مش بيغير أي عميل ولا صفقة ولا قسط.</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div>'
    + '</form>');
  document.getElementById('fCash').addEventListener('submit', ev => {
    ev.preventDefault();
    const v = document.getElementById('cashVal').value;
    DB.settings.cashBase = r2(num(v));
    DB.settings.cashBaseAt = Date.now();
    saveDB(); closeSheet(); render();
  });
}

function capitalSheet(){
  openSheet('<h2>رأس المال الابتدائي</h2>'
    + '<form id="fCap">'
    + '<div class="field"><label>المبلغ اللي بدأت بيه</label><input id="capVal" type="number" inputmode="decimal" step="0.01" value="' + (Number(DB.settings.capital) || 0) + '"></div>'
    + '<div class="hint">ده الفلوس اللي كانت معاك قبل ما تبدأ التقسيط. بيتحسب مرة واحدة في السيولة.</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div>'
    + '</form>');
  document.getElementById('fCap').addEventListener('submit', ev => {
    ev.preventDefault();
    DB.settings.capital = r2(num(document.getElementById('capVal').value));
    saveDB(); closeSheet(); render();
  });
}

function noteSheet(id){
  const c = getCustomer(id);
  if(!c) return;
  openSheet('<h2>إضافة ملاحظة</h2>'
    + '<form id="fNote">'
    + '<div class="field"><label>الملاحظة</label><textarea id="nText" rows="4" placeholder="مثال: ضاف مروحة على نفس التقسيط" required></textarea></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div>'
    + '</form>');
  document.getElementById('fNote').addEventListener('submit', ev => {
    ev.preventDefault();
    const txt = document.getElementById('nText').value.trim();
    if(!txt) return;
    const line = '• ' + dLabel(todayISO()) + ': ' + txt;
    c.note = c.note ? (c.note + '\n' + line) : line;
    saveDB(); closeSheet(); render();
  });
}

function paySheet(dealId, instId){
  const deal = getDeal(dealId);
  if(!deal) return;
  const rows = dealRows(deal);
  const row = instId ? rows.find(r => r.id === instId) : rows.find(r => r.status !== 'paid');
  const instNo = instId ? (rows.findIndex(r => r.id === instId) + 1) : 0;
  const prefill = row ? r2(row.unpaid) : r2(dealRemaining(deal));
  const pays = paymentsOf(dealId);
  let html = '<h2>' + (instId ? ('القسط ' + instNo) : 'تسجيل دفعة') + '</h2>';
  html += '<div class="hint" style="margin-bottom:8px">' + esc(deal.item || 'صفقة')
    + (instId
      ? (' — القسط ' + fmt2(row.amount) + ' ج.م • وصل منه <b>' + fmt2(row.paidPart) + '</b> • الباقي <b>' + fmt2(row.unpaid) + '</b> ج.م')
      : (' — الباقي عليه: <b>' + fmt(dealRemaining(deal)) + '</b> ج.م'))
    + '</div>';
  html += '<form id="fPay">'
    + '<div class="field-row">'
    + '<div class="field"><label>' + (instId ? 'المبلغ اللي وصل' : 'المبلغ') + '</label><input id="pAmount" type="number" inputmode="decimal" step="0.01" value="' + (prefill > 0 ? prefill : '') + '" required></div>'
    + '<div class="field"><label>التاريخ</label><input id="pDate" type="date" value="' + todayISO() + '"></div>'
    + '</div>'
    + '<div class="field"><label>ملاحظة (اختياري)</label><input id="pNote" placeholder="كاش / فودافون كاش ..."></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">' + (instId ? 'وصل' : 'حفظ الدفعة') + '</button></div>'
    + '</form>'
    + ((instId && row && row.paidPart > 0.005) ? '<button type="button" class="btn danger block" data-action="undo-inst" data-deal="' + dealId + '" data-inst="' + instId + '" style="margin-top:8px">ترجيع اللي اتسجل على القسط ده (' + fmt2(row.paidPart) + ' ج.م)</button>' : '');
  if(pays.length){
    html += '<div class="section-title">الدفعات المسجلة</div>';
    pays.slice().reverse().forEach(p => {
      html += '<div class="pay-row"><span>' + dLabel(p.date) + (p.note ? ' — ' + esc(p.note) : '') + '</span><span><b>' + fmt(p.amount) + '</b> <button class="mini ghost" data-action="del-payment" data-id="' + p.id + '">✕</button></span></div>';
    });
  }
  openSheet(html);
  document.getElementById('fPay').addEventListener('submit', ev => {
    ev.preventDefault();
    const amount = num(document.getElementById('pAmount').value);
    if(amount <= 0) return;
    if(instId){
      const nowRow = dealRows(getDeal(dealId)).find(r => r.id === instId);
      const cap = nowRow ? nowRow.unpaid : 0;
      if(amount > cap + 0.005){
        alert('المبلغ أكبر من الباقي على القسط (' + fmt2(cap) + ' ج.م). لو عايز تسجل مبلغ أكبر من كده، سجله من «تسجيل دفعة» تحت الصفقة.');
        return;
      }
    }
    const payRec = { id: uid(), dealId: dealId, amount: r2(amount), date: document.getElementById('pDate').value || todayISO(), note: document.getElementById('pNote').value.trim(), createdAtMs: Date.now() };
    if(instId){ payRec.instId = instId; if(!payRec.note) payRec.note = 'القسط ' + (dealRows(getDeal(dealId)).findIndex(r => r.id === instId) + 1); }
    DB.payments.push(payRec);
    const payDeal = DB.deals.find(x => x.id === dealId);
    if(payDeal) touchCustomer(payDeal.customerId);
    saveDB(); closeSheet(); render();
  });
}

function editInstSheet(dealId, instId){
  const deal = getDeal(dealId);
  if(!deal) return;
  const inst = (deal.installments || []).find(i => i.id === instId);
  if(!inst) return;
  const rows = dealRows(deal);
  const ix = rows.findIndex(r => r.id === instId);
  const row = ix >= 0 ? rows[ix] : null;
  const cur = r2(inst.amount);
  openSheet('<h2>تعديل قيمة القسط' + (ix >= 0 ? ' ' + (ix + 1) : '') + '</h2>'
    + '<div class="hint" style="margin-bottom:8px">ده بيعدّل <b>قيمة القسط نفسه</b> — <b>مش</b> بيسجّل فلوس وصلت. القيمة الحالية <b>' + fmt2(cur) + '</b> ج.م'
      + (row && row.partial ? ' • وصل منه <b>' + fmt2(row.paidPart) + '</b> • الباقي <b>' + fmt2(row.unpaid) + '</b> ج.م' : '')
      + (row && !row.partial && row.unpaid > 0 ? ' • لسه ما وصلكش منه حاجة' : '')
    + '</div>'
    + '<form id="fInst">'
    + '<div class="field-row">'
    + '<div class="field"><label>التاريخ</label><input id="iDue" type="date" value="' + esc(inst.due) + '"></div>'
    + '<div class="field"><label>قيمة القسط (مش اللي وصل)</label><input id="iAmt" type="number" inputmode="decimal" step="0.01" value="' + esc(cur) + '"></div>'
    + '</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ القيمة</button></div>'
    + '</form>'
    + '<button type="button" class="btn primary block" data-action="pay-from-inst" data-deal="' + dealId + '" data-inst="' + instId + '" style="margin-top:8px">سجّل دفعة على القسط ده</button>'
    + '<button type="button" class="btn ghost block" data-action="add-inst" data-deal="' + dealId + '" style="margin-top:8px">+ إضافة قسط زيادة</button>'
    + '<button type="button" class="btn danger block" data-action="del-inst" data-deal="' + dealId + '" data-inst="' + instId + '" style="margin-top:8px">حذف القسط ده</button>');
  document.getElementById('fInst').addEventListener('submit', ev => {
    ev.preventDefault();
    const raw = document.getElementById('iAmt').value;
    const val = r2(raw);
    if(String(raw == null ? '' : raw).trim() === '' || !(val > 0)){
      alert('خانة قيمة القسط فاضية أو صفر. لو حفظت كده القسط هيبقى صفر ومش هيتحصّل خالص. القيمة الحالية ' + fmt2(inst.amount) + ' ج.م — سيبها زي ما هي، أو اكتب قيمة أكبر من صفر. ولو اللي وصل من العميل مش كامل القسط، اقفله من غير تعديل واستخدم «سجّل دفعة على القسط ده».');
      return;
    }
    inst.due = document.getElementById('iDue').value || inst.due;
    inst.amount = val;
    saveDB(); closeSheet(); render();
  });
}

function dealMenu(dealId){
  const d = getDeal(dealId);
  if(!d) return;
  openSheet('<h2>' + esc(d.item || 'صفقة') + '</h2>'
    + '<div class="hint">السعر ' + fmt(d.total) + ' ج.م • المقدم ' + fmt(d.down) + ' ج.م • الباقي ' + fmt(dealRemaining(d)) + ' ج.م</div>'
    + '<div class="sheet-actions" style="flex-direction:column">'
    + '<button class="btn ghost block" data-action="add-inst" data-deal="' + d.id + '">+ إضافة قسط زيادة</button>'
    + '<button class="btn ghost block" data-action="close-sheet">رجوع</button>'
    + '<button class="btn danger block" data-action="del-deal" data-id="' + d.id + '">حذف الصفقة وكل دفعاتها</button>'
    + '</div>');
}

function menuRow(act, icon, title, sub){
  return '<button class="card" data-action="' + act + '" style="width:100%;text-align:right;display:block;margin-bottom:8px">'
    + '<div style="display:flex;align-items:center;gap:10px">'
    + '<span style="font-size:20px;line-height:1">' + icon + '</span>'
    + '<div style="flex:1"><div class="cust-name" style="font-size:15px">' + title + '</div>'
    + (sub ? '<div class="cust-line">' + sub + '</div>' : '') + '</div>'
    + '<span style="color:var(--muted);font-size:18px">&#8249;</span>'
    + '</div></button>';
}
function backRow(){ return '<button class="btn ghost block" data-action="settings-menu" style="margin-top:12px">رجوع</button>'; }

function settingsSheet(){
  openSheet('<h2>الإعدادات</h2>'
    + menuRow('settings-sync', '☁️', 'السيرفر', syncConfigured() ? 'مفعّل — بيرفع وينزّل لوحده' : 'مش مفعّل')
    + menuRow('settings-backup', '💾', 'النسخة الاحتياطية', 'تنزيل نسخة أو استرجاع من ملف')
    + menuRow('settings-notif', '🔔', 'التنبيهات ونسبة الربح', 'كام يوم قبل القسط والنسبة الافتراضية')
    + menuRow('settings-lock', '🔒', 'القفل', lockOn() ? 'شغال' : 'مقفول')
    + menuRow('settings-update', '⬇️', 'التحديث', 'إنت على النسخة ' + APP_VERSION)
    + menuRow('settings-about', 'ℹ️', 'عن التطبيق', 'أقساطي — محمود عبدالله')
    + '<button class="btn ghost block" data-action="close-sheet" style="margin-top:6px">إغلاق</button>');
}

function syncSheet(){
  openSheet('<h2>السيرفر</h2>'
    + '<div class="hint" style="margin-bottom:8px">لو عندك سيرفر مفعّل، البيانات بتترفع عليه أوتوماتيك وبتنزل منه على أي موبايل أو لابتوب. المفتاح بيتحفظ على الموبايل بس ومش بيتبعت جوه النسخة.' + (DB.settings.pendingSync ? '<br><b>في تعديلات مستنية تترفع أول ما النت يرجع.</b>' : '') + '</div>'
    + '<div class="field"><label>رابط السيرفر</label><input id="sSyncUrl" placeholder="https://..." value="' + esc(DB.settings.syncUrl || '') + '"></div>'
    + '<div class="field"><label>المفتاح</label><input id="sSyncKey" placeholder="المفتاح السري" value="' + esc(DB.settings.syncKey || '') + '"></div>'
    + '<button class="btn primary block" data-action="save-settings">حفظ</button>'
    + '<div class="sheet-actions" style="margin-top:8px"><button type="button" class="btn ghost" data-action="sync-push">ارفع دلوقتي</button><button type="button" class="btn ghost" data-action="sync-pull">نزّل من السيرفر</button></div>'
    + backRow());
}

function backupSheet(){
  openSheet('<h2>النسخة الاحتياطية</h2>'
    + '<div class="hint" style="margin-bottom:8px">البيانات محفوظة على الموبايل بس. خد نسخة كل فترة عشان متضيعش لو مسحت التطبيق أو غيّرت الموبايل.</div>'
    + '<button class="btn primary block" data-action="export" style="margin-bottom:8px">تنزيل نسخة احتياطية</button>'
    + '<label class="btn ghost block" style="text-align:center">استرجاع نسخة احتياطية<input id="importFile" type="file" accept="application/json,.json" style="display:none"></label>'
    + backRow());
  bindImport();
}

function notifSheet(){
  const days = Number(DB.settings.reminderDays) || 2;
  openSheet('<h2>التنبيهات ونسبة الربح</h2>'
    + '<div class="field"><label>التنبيه قبل ميعاد القسط بكام يوم</label><input id="sDays" type="number" inputmode="numeric" min="0" max="30" value="' + days + '"></div>'
    + '<div class="field"><label>نسبة الربح الافتراضية %</label><input id="sProfit" type="number" inputmode="decimal" step="0.1" min="0" value="' + (Number(DB.settings.profitPct) || 0) + '"></div>'
    + '<div class="hint" style="margin-bottom:10px">التطبيق بينبهك جوه نفسه أول ما تفتحه، وبإشعار على الموبايل لو وافقت على الإشعارات.</div>'
    + '<button class="btn ghost block" data-action="enable-notif" style="margin-bottom:8px">تفعيل إشعارات الموبايل</button>'
    + '<button class="btn primary block" data-action="save-settings">حفظ</button>'
    + backRow());
}

function lockSheet(){
  openSheet('<h2>القفل</h2>'
    + (lockOn()
      ? '<div class="hint" style="margin-bottom:8px">القفل شغال — التطبيق بيطلب الكود كل ما تفتحه أو ترجع له.</div>'
        + '<button class="btn ghost block" data-action="change-pin" style="margin-bottom:8px">تغيير الكود</button>'
        + '<button class="btn ghost block" data-action="show-recovery" style="margin-bottom:8px">كود الاسترجاع</button>'
        + '<button class="btn danger block" data-action="lock-off">إلغاء القفل</button>'
      : '<div class="hint" style="margin-bottom:8px">مفيش قفل دلوقتي. لو عملت كود من 4 أرقام، التطبيق هيطلبه كل ما تفتحه.</div>'
        + '<button class="btn primary block" data-action="lock-on">تفعيل القفل</button>')
    + backRow());
}

function updateSheet(){
  openSheet('<h2>التحديث</h2>'
    + '<div class="hint" style="margin-bottom:8px">إنت على النسخة <b>' + APP_VERSION + '</b>. دوس «دور على تحديث» ولو فيه جديد هينزّله ويثبته فوق القديم من غير ما بياناتك تتمسح.</div>'
    + '<button class="btn primary block" data-action="check-update">دور على تحديث</button>'
    + backRow());
}

function bindImport(){
  document.getElementById('importFile').addEventListener('change', ev => {
    const f = ev.target.files && ev.target.files[0];
    if(!f) return;
    const r = new FileReader();
    r.onload = () => {
      try{
        const d = JSON.parse(r.result);
        if(!d || !Array.isArray(d.customers)) throw new Error('الملف مش نسخة صحيحة');
        if(!confirm('هيتم ضم بيانات الملف لبياناتك — مفيش حاجة من اللي عندك هتتمسح. نكمل؟')) return;
        const stats = mergeRemoteInto(d);
        saveDB(); closeSheet(); state.view = 'home'; render();
        alert('تم ضم النسخة: اتضاف ' + stats.added + ' واتعدل ' + stats.updated + '.');
      }catch(e){ alert('مش عارف أقرا الملف: ' + e.message); }
    };
    r.readAsText(f);
  });
}

function aboutSheet(){
  openSheet('<h2>عن التطبيق</h2>'
    + '<div class="card" style="margin-bottom:10px">'
    + '<div class="cust-name" style="font-size:18px">أقساطي</div>'
    + '<div class="cust-line">تطبيق لتنظيم أقساط العملاء</div>'
    + '<div class="cust-line" style="margin-top:8px">إعداد: <b>محمود عبدالله</b></div>'
    + '<div class="cust-line">الإصدار ' + APP_VERSION + '</div>'
    + '</div>'
    + '<div class="hint">بياناتك محفوظة على موبايلك. لو فعّلت «السيرفر»، نسخة منها بتترفع على السيرفر بتاعك إنت بس. خد نسخة احتياطية كل فترة.</div>'
    + '<div class="sheet-actions"><button class="btn ghost" data-action="settings-menu">رجوع</button></div>');
}

function exportBackup(){
  if(window.Native && window.Native.saveBackup){
    window.Native.saveBackup(JSON.stringify(backupPayload()), 'aqsati-backup-' + todayISO() + '.json');
    return;
  }
  const data = JSON.stringify(backupPayload(), null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'aqsati-backup-' + todayISO() + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ====== نسخة على السيرفر ====== */
let syncTimer = null;
function syncConfigured(){ return !!(DB.settings.syncUrl && DB.settings.syncKey); }
function hasData(){
  return COLLECTIONS.some(function(c){ return Array.isArray(DB[c]) && DB[c].length > 0; });
}
function payloadCount(data){
  if(!data) return 0;
  return COLLECTIONS.reduce(function(s, c){ return s + (Array.isArray(data[c]) ? data[c].length : 0); }, 0);
}
let lastSigs = {}, lastIds = {};
function sigOf(rec){
  try{ return JSON.stringify(rec, function(k, v){ return k === 'updatedAt' ? undefined : v; }); }catch(e){ return ''; }
}
function syncMetaInit(){
  lastSigs = {}; lastIds = {};
  COLLECTIONS.forEach(function(c){
    const arr = Array.isArray(DB[c]) ? DB[c] : [];
    lastIds[c] = arr.map(function(r){ return r && r.id; }).filter(Boolean);
    arr.forEach(function(r){ if(r && r.id) lastSigs[c + '|' + r.id] = sigOf(r); });
  });
}
function stampChanges(){
  const now = Date.now();
  if(!DB.deleted || typeof DB.deleted !== 'object') DB.deleted = {};
  COLLECTIONS.forEach(function(c){
    if(!Array.isArray(DB[c])) DB[c] = [];
    const curIds = DB[c].map(function(r){ return r && r.id; }).filter(Boolean);
    const curSet = {};
    curIds.forEach(function(id){ curSet[id] = true; });
    (lastIds[c] || []).forEach(function(id){
      if(!curSet[id]){
        if(!DB.deleted[c]) DB.deleted[c] = {};
        DB.deleted[c][id] = now;
      }
    });
    DB[c].forEach(function(r){
      if(!r || !r.id) return;
      const key = c + '|' + r.id;
      const sig = sigOf(r);
      if(lastSigs[key] === undefined){ if(!r.updatedAt) r.updatedAt = now; }
      else if(lastSigs[key] !== sig){ r.updatedAt = now; }
      lastSigs[key] = sigOf(r);
    });
    lastIds[c] = curIds;
  });
  const cutoff = now - 180 * 86400000;
  Object.keys(DB.deleted).forEach(function(c){
    const m = DB.deleted[c] || {};
    Object.keys(m).forEach(function(id){ if(!m[id] || m[id] < cutoff) delete m[id]; });
    if(!Object.keys(m).length) delete DB.deleted[c];
  });
}
let lastSettingsSig = null;
function settingsSigOf(st){
  const c = Object.assign({}, st || {}); delete c.updatedAt;
  return JSON.stringify(cleanSettings(c));
}
function stampSettings(){
  const sig = settingsSigOf(DB.settings);
  if(lastSettingsSig === null){ lastSettingsSig = sig; return; }
  if(sig !== lastSettingsSig){
    DB.settings.updatedAt = Date.now();
    lastSettingsSig = settingsSigOf(DB.settings);
  }
}
/* دمج الإعدادات: الأحدث بيكسب، ولو الجهاز لسه بإعدادات افتراضية بياخد إعدادات النسخة */
function mergeSettings(remoteSt){
  const def = defaultDB().settings;
  const loc = DB.settings || {};
  const rem = cleanSettings(remoteSt || {});
  const out = Object.assign({}, def, loc);
  const remAt = Number(rem.updatedAt || 0), locAt = Number(loc.updatedAt || 0);
  Object.keys(rem).forEach(function(k){
    if(k === 'updatedAt') return;
    const missing = (out[k] === undefined);
    const isDefault = (def[k] !== undefined && out[k] === def[k]);
    if(remAt > locAt || missing || isDefault) out[k] = rem[k];
  });
  out.updatedAt = Math.max(remAt, locAt);
  return out;
}
function saveLocal(){
  try{
    stampSettings();
    stampChanges();
    localStorage.setItem(LS_KEY, JSON.stringify(DB));
  }catch(e){}
}
function backupPayload(){
  const clean = JSON.parse(JSON.stringify(DB));
  clean.settings = cleanSettings(clean.settings);
  return clean;
}
function syncPayload(){
  return { savedAt: Date.now(), data: backupPayload() };
}
function syncPush(manual){
  if(!syncConfigured()) return;
  if(!hasData()){
    if(manual) alert('بياناتك فاضية دلوقتي — مش هرفع نسخة فاضية على السيرفر. نزّل من السيرفر الأول أو استرجع نسختك.');
    return;
  }
  if(manual && !DB.settings.lastSync && !confirm('إنت لسه منزّلتش نسخة من السيرفر على الموبايل ده. لو فيه بيانات هناك، اللي عندك هيستبدلها. نكمل؟')) return;
  const payload = syncPayload();
  if(!navigator.onLine){
    DB.settings.pendingSync = true; saveLocal();
    if(manual) alert('مفيش نت دلوقتي. البيانات محفوظة على الموبايل وهتترفع أول ما النت يرجع.');
    return;
  }
  fetch(DB.settings.syncUrl, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'x-key': DB.settings.syncKey }, body: JSON.stringify(payload) })
    .then(function(r){
      if(r.status === 409){
        DB.settings.pendingSync = true; saveLocal();
        if(manual) alert('في نسخة أحدث على السيرفر. نزّلها الأول (نزّل من السيرفر) وبعدها ارفع.');
        else syncPull(false);
        throw new Error('server newer');
      }
      if(!r.ok) throw new Error('HTTP ' + r.status);
      DB.settings.lastSync = payload.savedAt;
      DB.settings.pendingSync = false;
      saveLocal();
      if(manual) alert('اترفعت على السيرفر.');
    })
    .catch(function(e){ if(manual && e.message !== 'server newer') alert('مش قادر أرفع: ' + e.message); });
}
function scheduleSyncPush(){
  if(!syncConfigured()) return;
  if(!hasData()) return;
  if(syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(function(){ syncPush(false); }, 2500);
}
function mergeRemoteInto(data){
  const now = Date.now();
  if(!DB.deleted || typeof DB.deleted !== 'object') DB.deleted = {};
  const remoteDeleted = (data && data.deleted) || {};
  const stats = { added: 0, updated: 0, removed: 0, kept: 0 };
  COLLECTIONS.forEach(function(c){
    if(!Array.isArray(DB[c])) DB[c] = [];
    const localById = {};
    DB[c].forEach(function(r){ if(r && r.id) localById[r.id] = r; });
    const rd = remoteDeleted[c] || {};
    Object.keys(rd).forEach(function(id){
      const ts = rd[id] || 0;
      if(!DB.deleted[c]) DB.deleted[c] = {};
      if(!DB.deleted[c][id] || DB.deleted[c][id] < ts) DB.deleted[c][id] = ts;
      const l = localById[id];
      if(l && ts >= (l.updatedAt || 0)){
        DB[c] = DB[c].filter(function(r){ return !(r && r.id === id); });
        delete localById[id];
        stats.removed++;
      }
    });
    const arr = Array.isArray(data && data[c]) ? data[c] : [];
    arr.forEach(function(r){
      if(!r || !r.id) return;
      const dead = (DB.deleted[c] || {})[r.id] || 0;
      if(dead && dead >= (r.updatedAt || 0)){ stats.kept++; return; }
      const l = localById[r.id];
      if(!l){ DB[c].push(r); stats.added++; return; }
      if((r.updatedAt || 0) > (l.updatedAt || 0)){ Object.assign(l, r); stats.updated++; }
      else stats.kept++;
    });
  });
  DB.settings = mergeSettings(data && data.settings);
  DB.settings.lastSync = now;
  DB.settings.pendingSync = false;
  syncMetaInit();
  saveLocal();
  return stats;
}
function applyRemote(data, savedAt){
  const stats = mergeRemoteInto(data);
  if(savedAt) DB.settings.lastSync = savedAt;
  saveLocal();
  render();
  return stats;
}
function syncPull(manual){
  if(!syncConfigured()) return;
  if(!manual && !DB.settings.lastSync && hasData()) return;
  if(!navigator.onLine){ if(manual) alert('مفيش نت دلوقتي.'); return; }
  fetch(DB.settings.syncUrl, { headers: { 'x-key': DB.settings.syncKey } })
    .then(function(r){ if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function(res){
      if(!res || !res.data || !Array.isArray(res.data.customers)) throw new Error('مفيش نسخة صالحة');
      if(payloadCount(res.data) === 0 && hasData()){
        if(manual) alert('النسخة اللي على السيرفر فاضية — مش هضمّها فوق بياناتك. لو عايز ترفع بياناتك دوس «ارفع دلوقتي».');
        return;
      }
      const remoteAt = res.savedAt || 0;
      const localAt = DB.settings.lastSync || 0;
      if(!manual && remoteAt <= localAt) return;
      const when = remoteAt ? new Date(remoteAt).toLocaleString('ar-EG') : '';
      if(!confirm('في نسخة على السيرفر (' + when + '). هنزّلها وأضمّها ببياناتك: الجديد بيتضاف، والتعديل الأحدث بيكسب، واللي اتمسح عندك مش بيرجع. نكمل؟')) return;
      applyRemote(res.data, remoteAt);
      alert('تم تنزيل النسخة وضمها.');
    })
    .catch(function(e){ if(manual) alert('مش قادر أنزّل: ' + e.message); });
}

/* ====== تنبيهات ====== */
function checkNotifications(){
  const days = Number(DB.settings.reminderDays) || 2;
  const soon = upcoming(days);
  if(!soon.length) return;
  if(!('Notification' in window) || Notification.permission !== 'granted') return;
  if(DB.settings.lastNotify === todayISO()) return;
  const total = soon.reduce((s, x) => s + x.row.unpaid, 0);
  try{
    new Notification('أقساطي', { body: 'عندك ' + soon.length + ' قسط مستحق خلال ' + days + ' يوم بإجمالي ' + fmt(total) + ' ج.م', icon: 'icon-192.png', tag: 'aqsati-due' });
    DB.settings.lastNotify = todayISO(); saveDB();
  }catch(e){ console.warn(e); }
}

/* ====== ربط مع تطبيق الأندرويد ====== */
function nativeSync(){
  try{
    if(!(window.Native && window.Native.syncReminders)) return;
    const days = Number(DB.settings.reminderDays) || 2;
    const items = upcoming(days).map(x => {
      const d = parseISO(x.row.due);
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() - days, 10, 0, 0, 0);
      return {
        id: x.deal.id + '_' + x.row.id,
        at: t.getTime(),
        title: 'قسط مستحق: ' + x.customer.name,
        body: fmt(x.row.unpaid) + ' ج.م — ' + (x.deal.item || 'صفقة') + ' — يوم ' + dLabel(x.row.due)
      };
    });
    window.Native.syncReminders(JSON.stringify(items));
  }catch(e){ console.warn('native', e); }
}

/* ====== أحداث ====== */
document.addEventListener('click', ev => {
  const tab = ev.target.closest('.tab');
  if(tab){ state.view = tab.dataset.view; render(); return; }
  const el = ev.target.closest('[data-action]');
  if(!el) return;
  const a = el.dataset.action;
  if(a === 'new-customer'){ entrySheet(); }
  else if(a === 'open-customer'){ state.customerId = el.dataset.id; state.view = 'customer'; render(); }
  else if(a === 'go-home'){ state.view = 'home'; render(); }
  else if(a === 'go-customers'){ state.view = 'customers'; render(); }
  else if(a === 'go-month'){ state.view = 'month'; render(); }
  else if(a === 'edit-customer'){ customerSheet(el.dataset.id); }
  else if(a === 'add-note'){ noteSheet(el.dataset.id); }
  else if(a === 'set-capital'){ capitalSheet(); }
  else if(a === 'set-cash'){ cashSheet(); }
  else if(a === 'about'){ aboutSheet(); }
  else if(a === 'partnership'){ partnershipSheet(); }
  else if(a === 'settle-cycle'){
    const v = partnershipModel();
    if(!v.cycleActive){ alert('الدورة لسه مابدأتش.'); return; }
    if(!v.rows.length){ alert('مفيش شركاء مسجلين.'); return; }
    const totalDue = v.rows.reduce(function(x, r){ return x + Math.max(0, r2(r.share - r.take)); }, 0);
    const nextStart = addDaysISO(v.cycleTo, 1);
    if(!confirm('تصفية الدورة ' + partnerCycleLabel() + '؟\nهيتسجل لكل شريك نصيبه (إجمالي ' + fmt(totalDue) + ' ج.م)، والدورة الجديدة تبدأ من ' + dLabel(nextStart) + '.')) return;
    v.rows.forEach(function(r){
      DB.settlements.push({ id: uid(), createdAtMs: Date.now(), partnerId: r.id, amount: Math.max(0, r2(r.share - r.take)), date: todayISO(), cycleStart: v.cycleFrom, cycleEnd: v.cycleTo, share: r.share, take: r.take });
    });
    DB.settings.partnerCycleStart = nextStart;
    saveDB(); closeSheet(); render();
    alert('تمت التصفية. الدورة الجديدة بتبدأ من ' + dLabel(nextStart) + '.');
  }
  else if(a === 'cust-copy'){ const cc = getCustomer(el.dataset.id); if(cc) copyText(customerDetailsText(cc)); }
  else if(a === 'cust-share'){ const cs = getCustomer(el.dataset.id); if(cs) shareText(customerDetailsText(cs)); }
  else if(a === 'settings-menu'){ settingsSheet(); }
  else if(a === 'settings-sync'){ syncSheet(); }
  else if(a === 'settings-backup'){ backupSheet(); }
  else if(a === 'settings-notif'){ notifSheet(); }
  else if(a === 'settings-lock'){ lockSheet(); }
  else if(a === 'settings-update'){ updateSheet(); }
  else if(a === 'settings-about'){ aboutSheet(); }
  else if(a === 'sync-push'){ const u=document.getElementById('sSyncUrl'), k=document.getElementById('sSyncKey'); if(u) DB.settings.syncUrl=u.value.trim(); if(k) DB.settings.syncKey=k.value.trim(); saveDB(); syncPush(true); }
  else if(a === 'sync-pull'){ const u=document.getElementById('sSyncUrl'), k=document.getElementById('sSyncKey'); if(u) DB.settings.syncUrl=u.value.trim(); if(k) DB.settings.syncKey=k.value.trim(); saveDB(); syncPull(true); }
  else if(a === 'new-partner'){ partnerSheet(null); }
  else if(a === 'edit-partner'){ partnerSheet(el.dataset.id); }
  else if(a === 'settle-partner'){ settleSheet(el.dataset.id); }
  else if(a === 'del-partner'){
    if(!confirm('حذف صاحب المال ده؟')) return;
    DB.partners = (DB.partners || []).filter(x => x.id !== el.dataset.id);
    saveDB(); render();
  }
  else if(a === 'new-order'){ orderSheet(); }
  else if(a === 'order-pay'){ orderPaySheet(el.dataset.id); }
  else if(a === 'order-buy'){ orderBuySheet(el.dataset.id); }
  else if(a === 'del-order-pay'){
    const o = (DB.orders || []).find(x => x.id === el.dataset.order);
    if(!o) return;
    o.payments = (o.payments || []).filter(x => x.id !== el.dataset.id);
    saveDB(); render();
  }
  else if(a === 'del-order'){
    if(!confirm('حذف الطلب ده؟')) return;
    DB.orders = (DB.orders || []).filter(x => x.id !== el.dataset.id);
    saveDB(); render();
  }
  else if(a === 'del-cash-sale'){
    const cs1 = (DB.cashSales || []).find(z => z.id === el.dataset.id);
    if(!cs1) return;
    if(!confirm('حذف البيع الكاش ده؟ الكمية هترجع للدكان.')) return;
    DB.cashSales = (DB.cashSales || []).filter(z => z.id !== cs1.id);
    const st1 = (DB.stock || []).find(z => z.id === cs1.stockId);
    if(st1){
      st1.qty = num(st1.qty) + num(cs1.qty);
      st1.sales = (st1.sales || []).filter(w => w.id !== cs1.id);
    }
    saveDB(); render();
  }
  else if(a === 'new-stock'){ stockSheet(null); }
  else if(a === 'edit-stock'){ stockSheet(el.dataset.id); }
  else if(a === 'sell-stock'){ sellStockSheet(el.dataset.id); }
  else if(a === 'del-stock'){
    if(!confirm('حذف الصنف من الدكان؟')) return;
    DB.stock = (DB.stock || []).filter(x => x.id !== el.dataset.id);
    saveDB(); render();
  }
  else if(a === 'withdraw-profit'){ withdrawSheet(); }
  else if(a === 'del-withdraw'){
    if(!confirm('حذف السحب ده؟')) return;
    DB.withdrawals = (DB.withdrawals || []).filter(x => x.id !== el.dataset.id);
    saveDB(); render();
  }
  else if(a === 'new-adv'){ advanceSheet(); }
  else if(a === 'edit-adv-due'){
    const adv1 = (DB.advances || []).find(x => x.id === el.dataset.id);
    if(!adv1) return;
    const v = prompt('تاريخ الرجوع المتوقع (سنة-شهر-يوم)، أو سيبها فاضية لو مش عارف:', adv1.dueDate || '');
    if(v === null) return;
    const t = (v || '').trim();
    if(t && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(t)){ alert('اكتب التاريخ بالشكل ده: 2026-12-25'); return; }
    adv1.dueDate = t;
    saveDB(); render();
  }
  else if(a === 'return-adv'){
    const adv = (DB.advances || []).find(x => x.id === el.dataset.id);
    if(!adv) return;
    if(!confirm('السلفة دي رجعت للخزنة؟')) return;
    adv.returned = true; adv.returnedDate = todayISO();
    saveDB(); render();
  }
  else if(a === 'delete-customer'){
    const c = getCustomer(el.dataset.id);
    if(!c) return;
    if(!confirm('حذف ' + c.name + ' وكل صفقاته ودفعاته؟')) return;
    DB.deals.filter(d => d.customerId === c.id).forEach(d => { DB.payments = DB.payments.filter(p => p.dealId !== d.id); });
    DB.deals = DB.deals.filter(d => d.customerId !== c.id);
    DB.customers = DB.customers.filter(x => x.id !== c.id);
    saveDB(); closeSheet(); state.view = 'home'; render();
  }
  else if(a === 'new-deal'){ dealSheet(el.dataset.cid); }
  else if(a === 'pay-inst'){ paySheet(el.dataset.deal, el.dataset.inst); }
  else if(a === 'pick-contact'){ pickContact(el.dataset.name, el.dataset.phone); }
  else if(a === 'undo-inst'){
    const du = getDeal(el.dataset.deal);
    if(!du) return;
    const instIdU = el.dataset.inst;
    const linked = DB.payments.filter(p => p.dealId === du.id && p.instId === instIdU);
    if(!linked.length){ alert('مفيش دفعات مربوطة بالقسط ده. تقدر تحذفها من «تسجيل دفعة».'); return; }
    const sumU = r2(linked.reduce((x, p) => x + num(p.amount), 0));
    if(!confirm('ترجيع كل اللي اتسجل على القسط ده (' + fmt2(sumU) + ' ج.م)؟')) return;
    DB.payments = DB.payments.filter(p => !(p.dealId === du.id && p.instId === instIdU));
    saveDB(); closeSheet(); render();
  }
  else if(a === 'toggle-inst'){
    const dt = getDeal(el.dataset.deal);
    if(!dt) return;
    const rows2 = dealRows(dt);
    const ix = rows2.findIndex(r => r.id === el.dataset.inst);
    if(ix < 0) return;
    const row2 = rows2[ix];
    if(row2.status === 'paid'){
      const linked = DB.payments.filter(p => p.dealId === dt.id && p.instId === row2.id);
      if(!linked.length){ alert('القسط ده متغطي بدفعات قديمة مش مربوطة بالقسط. لو عايز ترجّعه، احذف الدفعة من «تسجيل دفعة».'); return; }
      if(!confirm('ترجّع «القسط ' + (ix + 1) + '» لسه؟ الدفعة اللي مسجلها هتتشال.')) return;
      DB.payments = DB.payments.filter(p => !(p.dealId === dt.id && p.instId === row2.id));
      saveDB(); render(); return;
    }
    paySheet(dt.id, row2.id);
  }
  else if(a === 'cust-only'){
    const nEl = document.getElementById('eName');
    const nm = nEl ? nEl.value.trim() : '';
    if(!nm){ alert('اكتب اسم العميل الأول'); return; }
    const phEl = document.getElementById('ePhone');
    const nc2 = { id: uid(), name: nm, phone: phEl ? phEl.value.trim() : '', note: '', createdAt: todayISO() };
    DB.customers.push(nc2);
    saveDB(); closeSheet(); state.customerId = nc2.id; state.view = 'customer'; render();
  }
  else if(a === 'pay-deal'){ paySheet(el.dataset.id, null); }
  else if(a === 'pay-from-inst'){ paySheet(el.dataset.deal, el.dataset.inst); }
  else if(a === 'edit-inst'){ editInstSheet(el.dataset.deal, el.dataset.inst); }
  else if(a === 'deal-menu'){ dealMenu(el.dataset.id); }
  else if(a === 'del-deal'){
    const d = getDeal(el.dataset.id);
    if(!d) return;
    if(!confirm('حذف الصفقة «' + (d.item || '') + '» وكل دفعاتها؟')) return;
    DB.payments = DB.payments.filter(p => p.dealId !== d.id);
    DB.deals = DB.deals.filter(x => x.id !== d.id);
    saveDB(); closeSheet(); render();
  }
  else if(a === 'add-inst'){
    const d = getDeal(el.dataset.deal);
    if(!d) return;
    const last = (d.installments || []).slice().sort((x, y) => (x.due < y.due ? 1 : -1))[0];
    const due = last ? addMonths(last.due, 1) : todayISO();
    const amt = last ? last.amount : r2(dealRemaining(d));
    d.installments.push({ id: uid(), due: due, amount: amt });
    saveDB(); closeSheet(); render();
  }
  else if(a === 'del-inst'){
    const d = getDeal(el.dataset.deal);
    if(!d) return;
    if(!confirm('حذف القسط ده؟')) return;
    d.installments = d.installments.filter(i => i.id !== el.dataset.inst);
    saveDB(); closeSheet(); render();
  }
  else if(a === 'del-payment'){
    if(!confirm('حذف الدفعة دي؟')) return;
    DB.payments = DB.payments.filter(p => p.id !== el.dataset.id);
    saveDB(); closeSheet(); render();
  }
  else if(a === 'month-prev' || a === 'month-next'){
    const d = parseISO(state.month + '-01');
    d.setMonth(d.getMonth() + (a === 'month-next' ? 1 : -1));
    state.month = monthKey(d);
    render();
  }
  else if(a === 'close-sheet'){ closeSheet(); }
  else if(a === 'save-settings'){
    const v = document.getElementById('sDays');
    if(v) DB.settings.reminderDays = Math.max(0, Math.min(30, Math.round(num(v.value))));
    const pr = document.getElementById('sProfit');
    if(pr) DB.settings.profitPct = Math.max(0, num(pr.value));
    const su = document.getElementById('sSyncUrl');
    if(su) DB.settings.syncUrl = su.value.trim();
    const sk = document.getElementById('sSyncKey');
    if(sk) DB.settings.syncKey = sk.value.trim();
    saveDB(); closeSheet(); render();
    if(syncConfigured()) setTimeout(function(){ try{ syncPull(false); }catch(e){} }, 900);
  }
  else if(a === 'enable-notif'){
    if(!('Notification' in window)){ alert('الموبايل ده مش بيدعم الإشعارات.'); return; }
    Notification.requestPermission().then(p => {
      alert(p === 'granted' ? 'تم تفعيل الإشعارات.' : 'الإشعارات متقفلة. تقدر تفتحها من إعدادات الموبايل.');
    });
  }
  else if(a === 'check-update'){ checkUpdate(); }
  else if(a === 'do-install'){ doInstall(el.dataset.url || ''); }
  else if(a === 'lock-on'){ closeSheet(); startSetPin(''); }
  else if(a === 'change-pin'){ closeSheet(); startSetPin('اختار الكود الجديد'); }
  else if(a === 'lock-off'){
    if(!confirm('إلغاء القفل؟ التطبيق هيبقى مفتوح لأي حد يمسك الموبايل.')) return;
    DB.settings.lockEnabled = false;
    saveDB(); closeSheet(); lockSheet();
  }
  else if(a === 'show-recovery'){ showRecoverySheet(); }
  else if(a === 'export'){ exportBackup(); }
});

document.addEventListener('input', ev => {
  if(ev.target && ev.target.id === 'searchBox'){ state.query = ev.target.value; const p = ev.target.selectionStart; render(); const box = document.getElementById('searchBox'); if(box){ box.focus(); try{ box.setSelectionRange(p, p); }catch(e){} } }
});

document.getElementById('sheetWrap').addEventListener('click', ev => {
  if(ev.target.id === 'sheetWrap') closeSheet();
});
document.getElementById('btnSettings').addEventListener('click', settingsSheet);
document.getElementById('btnSync').addEventListener('click', syncSheet);

/* ====== بدء التشغيل ====== */
loadDB();
syncMetaInit();
if(!state.month) state.month = monthKey(new Date());
(function buildTabs(){
  const tabs = document.getElementById('tabs');
  if(!tabs) return;
  tabs.innerHTML = '';
  tabs.style.display = 'grid';
  tabs.style.gridTemplateColumns = 'repeat(4, 1fr)';
  tabs.style.gap = '2px';
  document.body.style.paddingBottom = '128px';
  const defs = [['home', '🏠', 'الرئيسية'], ['customers', '👥', 'العملاء'], ['cash', '💰', 'الخزنة'], ['advances', '💵', 'سلف'], ['stock', '🏬', 'الدكان'], ['orders', '🛒', 'طلبات'], ['partners', '🤝', 'المال'], ['late', '⏰', 'المتأخرين']];
  defs.forEach(function(d){
    const b = document.createElement('button');
    b.className = 'tab' + (d[0] === 'home' ? ' active' : '');
    b.dataset.view = d[0];
    b.innerHTML = '<span>' + d[1] + '</span>' + d[2];
    tabs.appendChild(b);
  });
})();
render();
checkNotifications();
setTimeout(function(){ try{ syncPull(false); }catch(e){} }, 1500);
window.addEventListener('online', function(){ if(DB.settings.pendingSync) syncPush(false); });
setTimeout(function(){ if(DB.settings.pendingSync && syncConfigured()) syncPush(false); }, 4000);

if('serviceWorker' in navigator && !(window.Native && window.Native.platform)){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e));
  });
}

/* ====== قفل التطبيق ====== */
function hashStr(str){
  let h1 = 0x811c9dc5 >>> 0, h2 = 0x1000193 >>> 0;
  for(let i = 0; i < str.length; i++){
    const c = str.charCodeAt(i);
    h1 = (((h1 ^ c) >>> 0) * 16777619) >>> 0;
    h2 = (((h2 + c * (i + 1)) >>> 0) * 2654435761) >>> 0;
  }
  return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
}
function pinHashOf(pin){
  if(!DB.settings.pinSalt){
    let s = '';
    const a = 'abcdefghijkmnpqrstuvwxyz23456789';
    for(let i = 0; i < 10; i++) s += a[Math.floor(Math.random() * a.length)];
    DB.settings.pinSalt = s;
  }
  return hashStr('aqsati|' + DB.settings.pinSalt + '|' + pin);
}
function lockOn(){ return !!(DB.settings && DB.settings.pinHash && DB.settings.lockEnabled !== false); }
function newRecoveryCode(){
  let s = '';
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for(let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)];
  return s.slice(0, 3) + '-' + s.slice(3);
}
let lockState = { mode: 'enter', buf: '', first: '', msg: '' };

function lockEl(){
  let e = document.getElementById('lockScreen');
  if(!e){
    e = document.createElement('div');
    e.id = 'lockScreen';
    document.body.appendChild(e);
  }
  return e;
}
function lockPadHtml(){
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
  return '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;width:100%;max-width:300px;margin-top:16px;direction:ltr">'
    + keys.map(k => k
      ? '<button data-k="' + k + '" style="height:62px;border-radius:18px;border:0;background:rgba(255,255,255,.16);color:#fff;font-size:24px;font-weight:700;cursor:pointer">' + k + '</button>'
      : '<span></span>').join('')
    + '</div>';
}
function paintLock(){
  const e = lockEl();
  const m = lockState;
  const titles = { enter: 'أدخل الكود', set: 'اختار كود من 4 أرقام', confirm: 'كرر الكود تاني', recovery: 'كود الاسترجاع', showcode: 'كود الاسترجاع بتاعك' };
  let html = '<div style="position:fixed;inset:0;z-index:99999;background:linear-gradient(160deg,#0f766e,#0b5c56);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:22px;overflow:auto">';
  if(m.mode === 'showcode'){
    html += '<div style="font-size:40px;margin-bottom:6px">🔑</div>'
      + '<div style="font-size:20px;font-weight:800;text-align:center">احفظ الكود ده</div>'
      + '<div style="margin:16px 0;font-size:32px;font-weight:800;letter-spacing:3px;background:rgba(255,255,255,.16);padding:14px 22px;border-radius:16px">' + esc(DB.settings.recoveryCode || '') + '</div>'
      + '<div style="font-size:15px;text-align:center;line-height:1.8;max-width:340px">ده كود الاسترجاع. لو نسيت كود القفل، بيه تفتح التطبيق وتعمل كود جديد — <b>من غير ما بياناتك تتمسح</b>. صوره أو اكتبه في مكان أمين.</div>'
      + '<button data-k="done" style="margin-top:22px;background:#fff;color:#0f766e;border:0;border-radius:16px;padding:14px 34px;font-size:18px;font-weight:800;cursor:pointer">حفظته، تمام</button>'
      + '</div>';
    e.innerHTML = html;
    e.onclick = lockClick;
    return;
  }
  html += '<div style="font-size:40px;margin-bottom:6px">🔒</div>'
    + '<div style="font-size:20px;font-weight:800;text-align:center">' + titles[m.mode] + '</div>';
  if(m.msg) html += '<div style="margin-top:10px;background:rgba(0,0,0,.25);padding:8px 14px;border-radius:12px;font-size:15px;text-align:center;max-width:330px;line-height:1.7">' + m.msg + '</div>';
  if(m.mode === 'recovery'){
    html += '<input id="lockRecovery" placeholder="مثال: ABC-234" autocomplete="off" style="margin-top:16px;max-width:300px;text-align:center;font-size:20px;letter-spacing:2px;padding:14px;border-radius:14px;border:0">'
      + '<button data-k="recover" style="margin-top:14px;background:#fff;color:#0f766e;border:0;border-radius:16px;padding:13px 30px;font-size:17px;font-weight:800;cursor:pointer">افتح التطبيق</button>'
      + '<button data-k="back" style="margin-top:14px;background:none;border:0;color:#cdeae6;font-size:15px;text-decoration:underline;cursor:pointer">رجوع للكود</button>';
  }else{
    html += '<div style="display:flex;gap:14px;justify-content:center;margin:18px 0 2px">'
      + [0, 1, 2, 3].map(i => '<span style="width:16px;height:16px;border-radius:50%;background:' + (i < m.buf.length ? '#fff' : 'rgba(255,255,255,.3)') + '"></span>').join('')
      + '</div>';
    html += lockPadHtml();
    if(m.mode === 'enter') html += '<button data-k="forgot" style="margin-top:20px;background:none;border:0;color:#cdeae6;font-size:15px;text-decoration:underline;cursor:pointer">نسيت الكود؟</button>';
    if(m.mode === 'set' || m.mode === 'confirm') html += '<button data-k="cancel" style="margin-top:20px;background:none;border:0;color:#cdeae6;font-size:15px;text-decoration:underline;cursor:pointer">إلغاء</button>';
  }
  html += '</div>';
  e.innerHTML = html;
  e.onclick = lockClick;
  if(m.mode === 'recovery'){
    const inp = document.getElementById('lockRecovery');
    if(inp){ inp.addEventListener('keydown', ev => { if(ev.key === 'Enter') lockRecover(); }); setTimeout(() => { try{ inp.focus(); }catch(e2){} }, 200); }
  }
}
function lockClick(ev){
  const b = ev.target.closest('[data-k]');
  if(!b) return;
  const k = b.dataset.k;
  if(k === 'done'){ unlockApp(); return; }
  if(k === 'forgot'){ lockState = { mode: 'recovery', buf: '', first: '', msg: 'اكتب كود الاسترجاع اللي ظهرلك أول مرة.' }; paintLock(); return; }
  if(k === 'back'){ lockState = { mode: 'enter', buf: '', first: '', msg: '' }; paintLock(); return; }
  if(k === 'cancel'){ unlockApp(); return; }
  if(k === 'recover'){ lockRecover(); return; }
  if(k === '⌫'){ lockState.buf = lockState.buf.slice(0, -1); paintLock(); return; }
  if(/^[0-9]$/.test(k)){
    if(lockState.buf.length >= 4) return;
    lockState.buf += k;
    paintLock();
    if(lockState.buf.length === 4) setTimeout(lockSubmit, 140);
  }
}
function lockRecover(){
  const inp = document.getElementById('lockRecovery');
  const v = (inp && inp.value || '').trim().toUpperCase().replace(/\s/g, '');
  const code = String(DB.settings.recoveryCode || '').toUpperCase();
  if(code && v === code){
    lockState = { mode: 'set', buf: '', first: '', msg: 'تمام. اختار كود جديد للقفل.' };
  }else{
    lockState = { mode: 'recovery', buf: '', first: '', msg: 'الكود مش صح. جرب تاني زي ما كتبته بالظبط.' };
  }
  paintLock();
}
function lockSubmit(){
  const m = lockState;
  const pin = m.buf;
  if(m.mode === 'enter'){
    if(pinHashOf(pin) === DB.settings.pinHash){
      unlockApp();
    }else{
      lockState = { mode: 'enter', buf: '', first: '', msg: 'الكود غلط، جرب تاني' };
      paintLock();
    }
    return;
  }
  if(m.mode === 'set'){
    lockState = { mode: 'confirm', buf: '', first: pin, msg: 'كرر نفس الكود' };
    paintLock();
    return;
  }
  if(m.mode === 'confirm'){
    if(pin === m.first){
      DB.settings.pinHash = pinHashOf(pin);
      DB.settings.lockEnabled = true;
      if(!DB.settings.recoveryCode) DB.settings.recoveryCode = newRecoveryCode();
      saveDB();
      lockState = { mode: 'showcode', buf: '', first: '', msg: '' };
      paintLock();
    }else{
      lockState = { mode: 'set', buf: '', first: '', msg: 'الكودين مش زي بعض. ابدأ من الأول.' };
      paintLock();
    }
  }
}
function unlockApp(){
  const e = document.getElementById('lockScreen');
  if(e) e.remove();
  render();
}
function startSetPin(msg){
  lockState = { mode: 'set', buf: '', first: '', msg: msg || '' };
  paintLock();
}
function lockApp(){
  if(!lockOn()) return;
  lockState = { mode: 'enter', buf: '', first: '', msg: '' };
  paintLock();
}
function showRecoverySheet(){
  openSheet('<h2>كود الاسترجاع</h2>'
    + '<div class="card" style="text-align:center">'
    + '<div style="font-size:28px;font-weight:800;letter-spacing:3px">' + esc(DB.settings.recoveryCode || '—') + '</div>'
    + '</div>'
    + '<div class="hint">لو نسيت كود القفل، اكتب الكود ده في شاشة القفل («نسيت الكود؟») وتقدر تعمل كود جديد — بياناتك مش بتتمسح.</div>'
    + '<div class="sheet-actions"><button class="btn primary" data-action="close-sheet">تمام</button></div>');
}

let lockHiddenAt = 0;
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'hidden'){
    lockHiddenAt = Date.now();
  }else if(lockHiddenAt && (Date.now() - lockHiddenAt) > 3000 && lockOn()){
    lockHiddenAt = 0;
    lockApp();
  }
});
window.addEventListener('pagehide', function(){ lockHiddenAt = Date.now(); });
window.addEventListener('pageshow', function(){
  if(lockHiddenAt && (Date.now() - lockHiddenAt) > 3000 && lockOn()) lockApp();
});
if(lockOn()) lockApp();

/* ====== التحديث من جوه التطبيق ====== */
function checkUpdate(){
  openSheet('<h2>التحديث</h2>'
    + '<div class="hint">النسخة اللي عندك: <b>' + APP_VERSION + '</b>.<br>بندور على آخر نسخة...</div>');
  fetch(UPDATE_BASE + 'version.json?t=' + Date.now(), { cache: 'no-store' })
    .then(function(r){ if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function(v){
      const latestCode = num(v.versionCode);
      const latestName = v.versionName || String(latestCode);
      if(!latestCode) throw new Error('ملف النسخة مش واضح');
      if(latestCode > APP_VERSION_CODE){
        const apkUrl = UPDATE_BASE + (v.apk || ('aqsati-' + latestName + '.apk'));
        openSheet('<h2>في نسخة جديدة</h2>'
          + '<div class="card"><div class="cust-top"><span class="cust-name">النسخة ' + esc(latestName) + '</span><span class="badge soft">عندك ' + APP_VERSION + '</span></div>'
          + (v.notes ? '<div class="cust-line" style="margin-top:8px">' + esc(v.notes) + '</div>' : '')
          + '</div>'
          + '<div class="hint">التحديث بينزل ويثبت فوق القديم — بياناتك وعملاؤك بيفضلوا زي ما هما. لو الموبايل سألك «تثبيت» دوس موافق.</div>'
          + '<button class="btn primary block" data-action="do-install" data-url="' + esc(apkUrl) + '" style="margin-bottom:8px">نزّل وثبّت</button>'
          + '<div class="sheet-actions"><button class="btn ghost" data-action="close-sheet">بعدين</button></div>');
      }else{
        openSheet('<h2>التحديث</h2>'
          + '<div class="card"><div class="cust-top"><span class="cust-name">إنت على آخر نسخة</span><span class="badge green">' + APP_VERSION + '</span></div></div>'
          + '<div class="hint">مفيش جديد دلوقتي. أول ما تنزل نسخة أحدث هتلاقيها هنا.</div>'
          + '<div class="sheet-actions"><button class="btn primary" data-action="close-sheet">تمام</button></div>');
      }
    })
    .catch(function(e){
      openSheet('<h2>التحديث</h2>'
        + '<div class="hint">مش قادر أشوف آخر نسخة دلوقتي (' + esc(e.message || '') + ').<br>اتأكد إن النت شغال وجرب تاني.</div>'
        + '<button class="btn primary block" data-action="check-update" style="margin-bottom:8px">جرب تاني</button>'
        + '<div class="sheet-actions"><button class="btn ghost" data-action="close-sheet">إغلاق</button></div>');
    });
}
function doInstall(url){
  if(!url){ alert('رابط التحديث مش موجود'); return; }
  if(window.Native && window.Native.installUpdate){
    try{
      window.Native.installUpdate(url);
      closeSheet();
      return;
    }catch(e){}
  }
  window.open(url, '_blank');
  alert('الملف بينزل في التنزيلات. افتحه ودوس «تثبيت» — بياناتك هتفضل زي ما هي.');
}
