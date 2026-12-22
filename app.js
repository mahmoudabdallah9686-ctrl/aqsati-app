'use strict';

/* ====== بيانات وأدوات ====== */
const LS_KEY = 'taqsit_v1';
const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];

function defaultDB(){ return { customers: [], deals: [], payments: [], settings: { reminderDays: 2, lastNotify: '' } }; }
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
      DB.settings = Object.assign({ reminderDays: 2, lastNotify: '' }, d.settings || {});
    }
  }catch(e){ console.warn('load failed', e); }
}
function saveDB(){
  try{ localStorage.setItem(LS_KEY, JSON.stringify(DB)); }
  catch(e){ alert('مش قادر يحفظ على الموبايل: ' + e.message); }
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
  let left = paidOf(deal.id);
  const t = todayISO();
  return insts.map(i => {
    const amt = r2(i.amount);
    let paidPart = 0, status = 'due';
    if(left >= amt - 0.005 && amt > 0){ paidPart = amt; status = 'paid'; left = r2(left - amt); }
    else if(left > 0.005){ paidPart = r2(left); status = 'partial'; left = 0; }
    else if(amt === 0){ status = 'paid'; }
    const unpaid = Math.max(0, r2(amt - paidPart));
    const late = status !== 'paid' && i.due && i.due < t;
    return { id: i.id, due: i.due, amount: amt, paidPart: paidPart, unpaid: unpaid, status: late ? 'late' : status, late: late };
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

/* ====== الرسم ====== */
const mainEl = () => document.getElementById('main');

function render(){
  if(!state.month) state.month = monthKey(new Date());
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === state.view));
  const title = document.getElementById('title');
  if(state.view === 'home'){ title.textContent = 'أقساطي'; mainEl().innerHTML = viewHome(); }
  else if(state.view === 'month'){ title.textContent = 'الشهر'; mainEl().innerHTML = viewMonth(); }
  else if(state.view === 'late'){ title.textContent = 'المتأخرين'; mainEl().innerHTML = viewLate(); }
  else if(state.view === 'customer'){ const c = getCustomer(state.customerId); title.textContent = c ? c.name : 'عميل'; mainEl().innerHTML = c ? viewCustomer(c) : viewHome(); }
  window.scrollTo(0, 0);
}

function viewHome(){
  const t = totals();
  const q = state.query.trim().toLowerCase();
  const list = DB.customers
    .filter(c => !q || (c.name || '').toLowerCase().includes(q) || (c.phone || '').includes(q))
    .slice()
    .sort((a, b) => {
      const sa = customerSummary(a.id), sb = customerSummary(b.id);
      if(sa.late !== sb.late) return sb.late - sa.late;
      return sa.remaining - sb.remaining === 0 ? (a.name || '').localeCompare(b.name || '', 'ar') : sb.remaining - sa.remaining;
    });
  const soon = upcoming(Number(DB.settings.reminderDays) || 2);
  let html = '';
  html += '<div class="hero">'
    + '<div class="hero-label">إجمالي اللي ليك عند الناس</div>'
    + '<div class="hero-value">' + fmt(t.owed) + ' <small>ج.م</small></div>'
    + '<div class="hero-sub"><span>متأخر: <b>' + fmt(t.late) + '</b> ج.م</span><span>عملاء: <b>' + t.customers + '</b></span></div>'
    + '</div>';

  if(soon.length){
    const names = soon.slice(0, 3).map(x => esc(x.customer.name) + ' (' + fmt(x.row.unpaid) + ')').join('، ');
    html += '<div class="notice"><b>مستحق خلال ' + (Number(DB.settings.reminderDays) || 2) + ' يوم: ' + soon.length + ' قسط</b>' + names + (soon.length > 3 ? ' وغيرهم' : '') + '</div>';
  }

  html += '<div class="search-row"><input id="searchBox" type="search" placeholder="دوّر على عميل بالاسم أو الرقم" value="' + esc(state.query) + '"><button class="btn primary" data-action="new-customer">+ عميل</button></div>';

  if(!DB.customers.length){
    html += '<div class="empty"><span class="big">🧾</span>لسه مفيش عملاء.<br>اضغط «+ عميل» وابدأ تسجل أول واحد.</div>';
  }else if(!list.length){
    html += '<div class="empty">مفيش عميل بالاسم ده.</div>';
  }else{
    html += '<div class="section-title">العملاء (' + list.length + ')</div>';
    list.forEach(c => {
      const s = customerSummary(c.id);
      let badge = '';
      if(s.late > 0) badge = '<span class="badge">متأخر ' + fmt(s.late) + '</span>';
      else if(s.remaining === 0 && s.deals) badge = '<span class="badge green">خلص</span>';
      const nextTxt = s.nextDue ? ('الجاي: ' + dLabel(s.nextDue.due) + ' — ' + fmt(s.nextDue.amount) + ' ج.م') : (s.deals ? 'مفيش أقساط جاية' : 'مفيش صفقات لسه');
      html += '<button class="card" data-action="open-customer" data-id="' + c.id + '">'
        + '<div class="cust-top"><span class="cust-name">' + esc(c.name) + '</span>' + badge + '</div>'
        + '<div class="cust-line">عليه: <b>' + fmt(s.remaining) + '</b> ج.م</div>'
        + '<div class="cust-line">' + nextTxt + '</div>'
        + '</button>';
    });
  }
  return html;
}

function viewCustomer(c){
  const s = customerSummary(c.id);
  const ds = dealsOf(c.id);
  let html = '<button class="btn ghost" data-action="go-home" style="margin-bottom:12px">‹ كل العملاء</button>';
  html += '<div class="card">'
    + '<div class="cust-top"><span class="cust-name" style="font-size:19px">' + esc(c.name) + '</span>' + (s.late > 0 ? '<span class="badge">متأخر ' + fmt(s.late) + '</span>' : '') + '</div>'
    + (c.phone ? '<div class="cust-line">📞 <a class="link" href="tel:' + esc(c.phone) + '">' + esc(c.phone) + '</a></div>' : '')
    + (c.note ? '<div class="cust-line">' + esc(c.note) + '</div>' : '')
    + '<div class="contact-row">'
    + (c.phone ? '<a class="btn ghost" href="' + esc(waLink(c.phone)) + '" target="_blank" rel="noopener">واتساب</a>' : '')
    + '<button class="btn ghost" data-action="edit-customer" data-id="' + c.id + '">تعديل البيانات</button>'
    + '</div>'
    + '<div class="money-row">'
    + '<div class="money-box hi"><div class="k">الباقي عليه</div><div class="v">' + fmt(s.remaining) + '</div></div>'
    + '<div class="money-box red"><div class="k">متأخر</div><div class="v">' + fmt(s.late) + '</div></div>'
    + '</div>'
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
    + '<div class="money-box"><div class="k">السعر</div><div class="v">' + fmt(d.total) + '</div></div>'
    + '<div class="money-box"><div class="k">مدفوع</div><div class="v">' + fmt(paid) + '</div></div>'
    + '<div class="money-box hi"><div class="k">الباقي</div><div class="v">' + fmt(remaining) + '</div></div>'
    + '</div>'
    + '<div class="progress"><i style="width:' + pct + '%"></i></div>'
    + '<div class="deal-meta" style="margin-top:6px">المقدم: ' + fmt(d.down) + ' ج.م • ' + rows.length + ' قسط</div>';

  rows.forEach(r => {
    const label = r.status === 'paid' ? 'مدفوع' : r.status === 'late' ? ('متأخر ' + Math.abs(daysBetween(todayISO(), r.due)) + ' يوم') : r.status === 'partial' ? 'مدفوع جزء' : '';
    const cls = r.status === 'paid' ? 'paid' : r.status === 'late' ? 'late' : '';
    html += '<div class="inst ' + cls + '">'
      + '<div class="inst-date">' + dLabel(r.due) + '</div>'
      + '<div class="inst-amt">' + fmt(r.amount) + ' ج.م' + (label ? ' <span class="tiny">(' + label + ')</span>' : '') + '</div>'
      + '<div class="inst-actions">'
      + (r.status !== 'paid' ? '<button class="mini go" data-action="pay-inst" data-deal="' + d.id + '" data-inst="' + r.id + '">دفع</button>' : '')
      + '<button class="mini ghost" data-action="edit-inst" data-deal="' + d.id + '" data-inst="' + r.id + '">✎</button>'
      + '</div></div>';
  });
  html += '<button class="btn ghost block" data-action="pay-deal" data-id="' + d.id + '" style="margin-top:10px">تسجيل دفعة</button>';
  html += '</div>';
  return html;
}

function viewMonth(){
  const mk = state.month;
  const d = parseISO(mk + '-01');
  const items = monthDue(mk);
  const total = items.reduce((s, x) => s + x.row.unpaid, 0);
  let html = '<div class="month-nav">'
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
    html += '<button class="card" data-action="open-customer" data-id="' + x.customer.id + '">'
      + '<div class="cust-top"><span class="cust-name">' + esc(x.customer.name) + '</span><span class="badge">متأخر ' + lateDays + ' يوم</span></div>'
      + '<div class="cust-line">' + esc(x.deal.item || 'صفقة') + ' — <b>' + fmt(x.row.unpaid) + '</b> ج.م</div>'
      + '<div class="cust-line">كان المفروض: ' + dLabel(x.row.due) + '</div>'
      + '</button>';
  });
  return html;
}

/* ====== الشيتات ====== */
function customerSheet(id){
  const c = id ? getCustomer(id) : null;
  openSheet('<h2>' + (c ? 'تعديل بيانات العميل' : 'عميل جديد') + '</h2>'
    + '<form id="fCust">'
    + '<div class="field"><label>الاسم *</label><input id="cName" required value="' + esc(c ? c.name : '') + '" placeholder="اسم العميل"></div>'
    + '<div class="field"><label>الموبايل</label><input id="cPhone" type="tel" inputmode="tel" value="' + esc(c ? c.phone : '') + '" placeholder="01xxxxxxxxx"></div>'
    + '<div class="field"><label>ملاحظة</label><input id="cNote" value="' + esc(c ? c.note : '') + '" placeholder="مثال: صاحب محل، بيتأخر شوية"></div>'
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

function dealSheet(cid){
  const t = todayISO();
  const first = addMonths(t, 1);
  openSheet('<h2>صفقة جديدة</h2>'
    + '<form id="fDeal">'
    + '<div class="field"><label>الحاجة اللي خدها</label><input id="dItem" placeholder="مثال: بوتاجاز / موبايل" required></div>'
    + '<div class="field-row">'
    + '<div class="field"><label>السعر الكلي</label><input id="dTotal" type="number" inputmode="decimal" step="0.01" required placeholder="0"></div>'
    + '<div class="field"><label>المقدم</label><input id="dDown" type="number" inputmode="decimal" step="0.01" value="0"></div>'
    + '</div>'
    + '<div class="field-row">'
    + '<div class="field"><label>عدد الأقساط</label><input id="dCount" type="number" inputmode="numeric" min="1" value="6"></div>'
    + '<div class="field"><label>كل كام شهر</label><input id="dEvery" type="number" inputmode="numeric" min="1" value="1"></div>'
    + '</div>'
    + '<div class="field-row">'
    + '<div class="field"><label>تاريخ أول قسط</label><input id="dFirst" type="date" value="' + first + '"></div>'
    + '<div class="field"><label>مبلغ القسط</label><input id="dAmount" type="number" inputmode="decimal" step="0.01" placeholder="بيتحسب لوحده"></div>'
    + '</div>'
    + '<div class="hint" id="dHint">سيب مبلغ القسط فاضي وهو هيقسم الباقي عليهم بالتساوي. بعد الحفظ تقدر تعدل أي قسط لوحده (تاريخ ومبلغ).</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ الصفقة</button></div>'
    + '</form>');
  const auto = () => {
    const total = num(document.getElementById('dTotal').value);
    const down = num(document.getElementById('dDown').value);
    const n = Math.max(1, Math.round(num(document.getElementById('dCount').value) || 1));
    const amtEl = document.getElementById('dAmount');
    if(amtEl.dataset.touched === '1') return;
    const rem = Math.max(0, total - down);
    amtEl.value = rem > 0 ? String(Math.round((rem / n) * 100) / 100) : '';
  };
  ['dTotal', 'dDown', 'dCount'].forEach(id => document.getElementById(id).addEventListener('input', auto));
  document.getElementById('dAmount').addEventListener('input', ev => { ev.target.dataset.touched = '1'; });
  document.getElementById('fDeal').addEventListener('submit', ev => {
    ev.preventDefault();
    const total = num(document.getElementById('dTotal').value);
    const down = num(document.getElementById('dDown').value);
    const n = Math.max(1, Math.round(num(document.getElementById('dCount').value) || 1));
    const every = Math.max(1, Math.round(num(document.getElementById('dEvery').value) || 1));
    const firstDue = document.getElementById('dFirst').value || first;
    let per = num(document.getElementById('dAmount').value);
    const rem = Math.max(0, total - down);
    if(!per) per = r2(rem / n);
    const insts = [];
    let acc = 0;
    for(let i = 0; i < n; i++){
      const amt = i === n - 1 ? r2(rem - acc) : per;
      acc = r2(acc + amt);
      insts.push({ id: uid(), due: addMonths(firstDue, i * every), amount: amt });
    }
    const deal = { id: uid(), customerId: cid, item: document.getElementById('dItem').value.trim(), total: r2(total), down: r2(down), installments: insts, createdAt: todayISO() };
    DB.deals.push(deal);
    saveDB(); closeSheet(); render();
  });
}

function paySheet(dealId, instId){
  const deal = getDeal(dealId);
  if(!deal) return;
  const rows = dealRows(deal);
  const row = instId ? rows.find(r => r.id === instId) : rows.find(r => r.status !== 'paid');
  const prefill = row ? Math.round(row.unpaid) : Math.round(dealRemaining(deal));
  const pays = paymentsOf(dealId);
  let html = '<h2>تسجيل دفعة</h2>';
  html += '<div class="hint" style="margin-bottom:8px">' + esc(deal.item || 'صفقة') + ' — الباقي عليه: <b>' + fmt(dealRemaining(deal)) + '</b> ج.م</div>';
  html += '<form id="fPay">'
    + '<div class="field-row">'
    + '<div class="field"><label>المبلغ</label><input id="pAmount" type="number" inputmode="decimal" step="0.01" value="' + (prefill > 0 ? prefill : '') + '" required></div>'
    + '<div class="field"><label>التاريخ</label><input id="pDate" type="date" value="' + todayISO() + '"></div>'
    + '</div>'
    + '<div class="field"><label>ملاحظة (اختياري)</label><input id="pNote" placeholder="كاش / فودافون كاش ..."></div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ الدفعة</button></div>'
    + '</form>';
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
    DB.payments.push({ id: uid(), dealId: dealId, amount: r2(amount), date: document.getElementById('pDate').value || todayISO(), note: document.getElementById('pNote').value.trim() });
    saveDB(); closeSheet(); render();
  });
}

function editInstSheet(dealId, instId){
  const deal = getDeal(dealId);
  if(!deal) return;
  const inst = (deal.installments || []).find(i => i.id === instId);
  if(!inst) return;
  openSheet('<h2>تعديل القسط</h2>'
    + '<form id="fInst">'
    + '<div class="field-row">'
    + '<div class="field"><label>التاريخ</label><input id="iDue" type="date" value="' + esc(inst.due) + '"></div>'
    + '<div class="field"><label>المبلغ</label><input id="iAmt" type="number" inputmode="decimal" step="0.01" value="' + esc(inst.amount) + '"></div>'
    + '</div>'
    + '<div class="sheet-actions"><button type="button" class="btn ghost" data-action="close-sheet">إلغاء</button><button class="btn primary" type="submit">حفظ</button></div>'
    + '<button type="button" class="btn ghost block" data-action="add-inst" data-deal="' + dealId + '" style="margin-top:8px">+ إضافة قسط زيادة</button>'
    + '<button type="button" class="btn danger block" data-action="del-inst" data-deal="' + dealId + '" data-inst="' + instId + '" style="margin-top:8px">حذف القسط ده</button>'
    + '</form>');
  document.getElementById('fInst').addEventListener('submit', ev => {
    ev.preventDefault();
    inst.due = document.getElementById('iDue').value || inst.due;
    inst.amount = r2(document.getElementById('iAmt').value);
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

function settingsSheet(){
  const days = Number(DB.settings.reminderDays) || 2;
  openSheet('<h2>الإعدادات</h2>'
    + '<div class="field"><label>التنبيه قبل ميعاد القسط بكام يوم</label><input id="sDays" type="number" inputmode="numeric" min="0" max="30" value="' + days + '"></div>'
    + '<div class="hint" style="margin-bottom:10px">التطبيق بينبهك جوه نفسه أول ما تفتحه، وبإشعار على الموبايل لو وافقت على الإشعارات.</div>'
    + '<button class="btn ghost block" data-action="enable-notif" style="margin-bottom:8px">تفعيل إشعارات الموبايل</button>'
    + '<div class="section-title">نسخة احتياطية</div>'
    + '<div class="hint" style="margin-bottom:8px">البيانات محفوظة على الموبايل بس. خد نسخة كل فترة عشان متضيعش لو مسحت التطبيق أو غيّرت الموبايل.</div>'
    + '<button class="btn ghost block" data-action="export" style="margin-bottom:8px">تنزيل نسخة احتياطية</button>'
    + '<label class="btn ghost block" style="text-align:center;margin-bottom:8px">استرجاع نسخة احتياطية<input id="importFile" type="file" accept="application/json,.json" style="display:none"></label>'
    + '<div class="sheet-actions"><button class="btn primary" data-action="save-settings">حفظ</button><button class="btn ghost" data-action="close-sheet">إغلاق</button></div>'
    + '<div class="tiny" style="margin-top:14px;text-align:center">أقساطي — البيانات على موبايلك بس</div>');
  document.getElementById('importFile').addEventListener('change', ev => {
    const f = ev.target.files && ev.target.files[0];
    if(!f) return;
    const r = new FileReader();
    r.onload = () => {
      try{
        const d = JSON.parse(r.result);
        if(!d || !Array.isArray(d.customers)) throw new Error('الملف مش نسخة صحيحة');
        if(!confirm('هيتم استبدال كل البيانات الحالية بالنسخة اللي في الملف. تكمل؟')) return;
        DB = { customers: d.customers || [], deals: d.deals || [], payments: d.payments || [], settings: Object.assign({ reminderDays: 2, lastNotify: '' }, d.settings || {}) };
        saveDB(); closeSheet(); state.view = 'home'; render();
        alert('تم استرجاع النسخة.');
      }catch(e){ alert('مش عارف أقرا الملف: ' + e.message); }
    };
    r.readAsText(f);
  });
}

function exportBackup(){
  const data = JSON.stringify(DB, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'aqsati-backup-' + todayISO() + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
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

/* ====== أحداث ====== */
document.addEventListener('click', ev => {
  const tab = ev.target.closest('.tab');
  if(tab){ state.view = tab.dataset.view; render(); return; }
  const el = ev.target.closest('[data-action]');
  if(!el) return;
  const a = el.dataset.action;
  if(a === 'new-customer'){ customerSheet(null); }
  else if(a === 'open-customer'){ state.customerId = el.dataset.id; state.view = 'customer'; render(); }
  else if(a === 'go-home'){ state.view = 'home'; render(); }
  else if(a === 'edit-customer'){ customerSheet(el.dataset.id); }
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
  else if(a === 'pay-deal'){ paySheet(el.dataset.id, null); }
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
    saveDB(); closeSheet(); render();
  }
  else if(a === 'enable-notif'){
    if(!('Notification' in window)){ alert('الموبايل ده مش بيدعم الإشعارات.'); return; }
    Notification.requestPermission().then(p => {
      alert(p === 'granted' ? 'تم تفعيل الإشعارات.' : 'الإشعارات متقفلة. تقدر تفتحها من إعدادات الموبايل.');
    });
  }
  else if(a === 'export'){ exportBackup(); }
});

document.addEventListener('input', ev => {
  if(ev.target && ev.target.id === 'searchBox'){ state.query = ev.target.value; const p = ev.target.selectionStart; render(); const box = document.getElementById('searchBox'); if(box){ box.focus(); try{ box.setSelectionRange(p, p); }catch(e){} } }
});

document.getElementById('sheetWrap').addEventListener('click', ev => {
  if(ev.target.id === 'sheetWrap') closeSheet();
});
document.getElementById('btnSettings').addEventListener('click', settingsSheet);

/* ====== بدء التشغيل ====== */
loadDB();
if(!state.month) state.month = monthKey(new Date());
render();
checkNotifications();

if('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e));
  });
}
