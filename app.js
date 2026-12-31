const FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSfGJtE0EDrqeBnySbNHFnzYmU2mbHge6eBHNQ3nnuZLC6Bf8A/formResponse";

const ENTRY = {
  date: "entry.2101330737",
  item: "entry.929138264",
  type: "entry.513085917",
  person: "entry.2133739501",
  qty: "entry.617108285",
  customer: "entry.737578233",
  content: "entry.1020565408",
  note: "entry.1214459614",
  paymentNote: "entry.1546836264",
  expiry: "entry.1590477066"
};

const PEOPLE = [
  "黃志宏",
  "吳書璇",
  "張卜介",
  "潘虹吟"
];

const ITEMS = [
  "膠潤水亮飲-8包/盒",
  "膠潤水亮飲-散包",
  "元氣茶酵素-2025袋裝",
  "元氣茶酵素-2025盒裝",
  "元氣茶酵素-空白鋁袋",
  "早安小一號綠咖啡90入",
  "早安小一號綠咖啡30入",
  "減脂黑咖啡90入",
  "元氣益生菌2克/包",
  "完膜肽健衛兵-升級版",
  "新A肽-15ml滴管瓶",
  "新超肽-真空瓶30ml",
  "新姬肽御竉呼呼霜30ml-盒",
  "新姬肽御竉呼呼霜250ml",
  "美白精華液2026-50ml-盒",
  "水漾肌保濕活膚露100ml-盒",
  "無痕肌修膚水凝乳30ml盒-軟管",
  "大水凝乳",
  "MW肽極粹安撫面膜",
  "青春調理凝膠15ml盒",
  "MinWin口腔護理保健液",
  "勇腱潤節舒緩霜30ML",
  "大勇腱250ml",
  "即克鬆15mL-盒"
];

const SHEET_BASE =
  "https://docs.google.com/spreadsheets/d/13tRDiHhpYCaUyIrIkLL3PB6bcB8u5aT583TEwqMzH34/gviz/tq";
const SHEET_GID = "813555188";
const SHEET_QUERY = "SELECT B,C,D WHERE B IS NOT NULL";

const $ = id => document.getElementById(id);

let STOCK_TOTAL = {};
let STOCK_BATCHES = {};
let SELECTED = new Set();

function esc(s){
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
  }[c]));
}

function localToday(){
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,"0");
  const day = String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}

function normalizeExpiry(raw){
  const s = String(raw ?? "").trim();
  if(!s) return "";

  const compact=s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if(compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;

  // Google GViz date value, e.g. Date(2028,2,31)
  const gv = s.match(/^Date\((\d+),(\d+),(\d+)\)$/);
  if(gv){
    const y = Number(gv[1]);
    const m = Number(gv[2]) + 1;
    const d = Number(gv[3]);
    return `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
  }

  const m = s.match(/(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/);
  if(m){
    return `${m[1]}-${m[2].padStart(2,"0")}-${m[3].padStart(2,"0")}`;
  }

  return s;
}

function expirySortValue(expiry){
  if(!expiry) return -Infinity;
  const m = String(expiry).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
  return -Infinity;
}

function stockText(name){
  if(!(name in STOCK_TOTAL)) return "庫存 —";
  return `庫存 ${STOCK_TOTAL[name]}`;
}

function batchStock(name, expiry){
  const list = STOCK_BATCHES[name] || [];
  const hit = list.find(x => x.expiry === expiry);
  return hit ? Number(hit.stock) : NaN;
}

function sortedDatedBatches(name){
  return (STOCK_BATCHES[name] || [])
    .filter(x => x.expiry)
    .sort((a,b) => {
      // 尚有庫存的批次優先；同一組依效期由早到晚排列。
      const hasStock = row => Number.isFinite(Number(row.stock)) && Number(row.stock) > 0;
      const stockPriority = Number(hasStock(b)) - Number(hasStock(a));
      if(stockPriority) return stockPriority;

      const aDate = expirySortValue(a.expiry);
      const bDate = expirySortValue(b.expiry);
      if(aDate === bDate) return 0;
      if(!Number.isFinite(aDate)) return 1;
      if(!Number.isFinite(bDate)) return -1;
      return aDate - bDate;
    });
}

function expiryOptionsHtml(name, selectedValue=""){
  const batches = [...(STOCK_BATCHES[name] || [])];

  const dated = sortedDatedBatches(name);

  const old = batches.filter(x => !x.expiry);

  const options = [];
  for(const row of dated){
    options.push(
      `<option value="${esc(row.expiry)}" ${row.expiry === selectedValue ? "selected" : ""}>` +
      `${esc(row.expiry)}（庫存 ${esc(row.stock)}）</option>`
    );
  }

  // 舊制空白效期放最後，不會成為預設。
  for(const row of old){
    options.push(
      `<option value="未記效期" ${selectedValue === "未記效期" ? "selected" : ""}>` +
      `未記效期（舊資料；庫存 ${esc(row.stock)}）</option>`
    );
  }

  if(!options.length){
    return `<option value="">此品項尚無效期資料</option>`;
  }

  return options.join("");
}

function defaultExpiry(name){
  const dated = sortedDatedBatches(name);

  if(dated.length) return dated[0].expiry;

  const hasOld = (STOCK_BATCHES[name] || []).some(x => !x.expiry);
  return hasOld ? "未記效期" : "";
}

function syncPaymentFields(){
  const paid = $("paymentStatus").value === "收入日期";
  $("paymentDateField").classList.toggle("hidden", !paid);
  $("paymentDate").disabled = !paid;
  $("paymentDate").required = paid;
  if(!paid) $("paymentDate").value = "";
}

function paymentNoteValue(status, date){
  if(status === "未收" || status === "免收" || status === "！") return status;
  if(status !== "收入日期") throw new Error("請選擇款項狀態。");
  const match = String(date || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!match) throw new Error("請填寫收入日期。");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  if(year < 1912 || parsed.getUTCFullYear() !== year ||
     parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day){
    throw new Error("請填寫有效的西元收入日期。");
  }
  return `收入日期 ${date}`;
}

function init(){
  $("date").value = localToday();

  $("person").innerHTML =
    `<option value="">請選擇</option>` +
    PEOPLE.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join("");

  $("type").addEventListener("change", renderSelected);
  $("paymentStatus").addEventListener("change", syncPaymentFields);
  syncPaymentFields();

  renderPicker();
  renderSelected();
  loadStock();
}

function renderPicker(){
  const q = $("itemSearch").value.trim().toLowerCase();
  const list = ITEMS.filter(name => name.toLowerCase().includes(q));

  $("itemList").innerHTML = list.map(name => {
    const checked = SELECTED.has(name);
    return `
      <label class="item-row ${checked ? "selected" : ""}">
        <input class="item-check" type="checkbox" value="${esc(name)}" ${checked ? "checked" : ""}>
        <span class="item-name">${esc(name)}</span>
        <span class="stock-pill" data-stock-name="${esc(name)}">${stockText(name)}</span>
      </label>`;
  }).join("");

  document.querySelectorAll(".item-check").forEach(cb => {
    cb.addEventListener("change", () => {
      if(cb.checked) SELECTED.add(cb.value);
      else SELECTED.delete(cb.value);
      renderPicker();
      renderSelected();
    });
  });

  refreshStockPills();
}

function refreshStockPills(){
  document.querySelectorAll("[data-stock-name]").forEach(elm => {
    const name = elm.dataset.stockName;
    if(!(name in STOCK_TOTAL)){
      elm.textContent = "庫存 —";
      elm.className = "stock-pill";
      return;
    }

    const raw = STOCK_TOTAL[name];
    const num = Number(raw);
    elm.textContent = `庫存 ${raw}`;

    if(Number.isFinite(num) && num <= 0) elm.className = "stock-pill zero";
    else if(Number.isFinite(num) && num <= 5) elm.className = "stock-pill low";
    else elm.className = "stock-pill";
  });
}

function renderSelected(){
  const names = [...SELECTED];
  const type = $("type").value;

  $("pickerLabel").textContent =
    names.length ? `已選 ${names.length} 項` : "選擇品項";

  $("selectedSummary").textContent =
    names.length ? `已選 ${names.length} 項` : "尚未選擇品項";

  if(!names.length){
    $("selectedItemsBox").innerHTML = `<span class="muted">尚未選擇品項</span>`;
    return;
  }

  $("selectedItemsBox").innerHTML = names.map(name => {
    const expiryControl = type === "入庫"
      ? `<label class="expiry-field">效期
           <input class="selected-expiry" data-name="${esc(name)}" type="date" required>
         </label>`
      : `<label class="expiry-field">效期
           <select class="selected-expiry" data-name="${esc(name)}" required>
             ${expiryOptionsHtml(name, defaultExpiry(name))}
           </select>
         </label>`;

    return `
      <div class="selected-row selected-row-expiry" data-selected="${esc(name)}">
        <div class="selected-name-wrap">
          <div class="selected-name">${esc(name)}</div>
          <span class="stock-pill">${stockText(name)}</span>
        </div>
        ${expiryControl}
        <label class="qty-field">數量
          <input class="selected-qty" data-name="${esc(name)}"
                 type="number" min="0.01" step="0.01" placeholder="數量">
        </label>
        <button class="remove-btn" type="button" data-remove="${esc(name)}">×</button>
      </div>
    `;
  }).join("");

  document.querySelectorAll("[data-remove]").forEach(btn => {
    btn.addEventListener("click", () => {
      SELECTED.delete(btn.dataset.remove);
      renderPicker();
      renderSelected();
    });
  });
}

$("itemPickerBtn").addEventListener("click", () => {
  $("itemPickerPanel").classList.toggle("hidden");
});

$("itemSearch").addEventListener("input", renderPicker);

$("clearItemsBtn").addEventListener("click", () => {
  SELECTED.clear();
  renderPicker();
  renderSelected();
});

$("refreshStockBtn").addEventListener("click", loadStock);

function loadStock(){
  $("stockSyncText").textContent = "正在更新 Google Sheet 庫存與效期…";

  const callbackName =
    "__stockCallback_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  const script = document.createElement("script");

  const timeout = setTimeout(() => {
    cleanup();
    $("stockSyncText").textContent =
      "庫存暫時無法更新；品項清單仍可正常使用。";
  }, 12000);

  function cleanup(){
    clearTimeout(timeout);
    try{ delete window[callbackName]; }catch{}
    script.remove();
  }

  window[callbackName] = data => {
    try{
      const rows = data?.table?.rows || [];
      const totals = {};
      const batches = {};

      for(const row of rows){
        const name = String(row?.c?.[0]?.f ?? row?.c?.[0]?.v ?? "").trim();
        const expiryRaw = String(row?.c?.[1]?.f ?? row?.c?.[1]?.v ?? "").trim();
        const stockRaw = String(row?.c?.[2]?.f ?? row?.c?.[2]?.v ?? "").trim();

        if(!name) continue;

        const expiry = normalizeExpiry(expiryRaw);
        const num = Number(String(stockRaw).replace(/,/g, ""));

        // 總庫存只統計「有填效期」的批次。
        // C 欄空白代表舊制資料，只保留在批次清單供辨識，不計入總庫存。
        if(expiry){
          if(!(name in totals)) totals[name] = 0;
          if(Number.isFinite(num)) totals[name] += num;
        }

        if(!batches[name]) batches[name] = [];
        batches[name].push({
          expiry,
          stock: Number.isFinite(num) ? num : stockRaw
        });
      }

      STOCK_TOTAL = Object.fromEntries(
        Object.entries(totals).map(([k,v]) => [k, Number.isInteger(v) ? v : Number(v.toFixed(2))])
      );
      STOCK_BATCHES = batches;

      refreshStockPills();
      renderSelected();

      const matched = ITEMS.filter(name => name in STOCK_BATCHES).length;
      $("stockSyncText").textContent =
        `庫存與效期已更新；固定品項匹配 ${matched}/${ITEMS.length}。`;
    }catch(err){
      console.error(err);
      $("stockSyncText").textContent =
        "庫存資料格式異常；請確認 B=品項、C=效期、D=數量。";
    }finally{
      cleanup();
    }
  };

  const params = new URLSearchParams({
    gid: SHEET_GID,
    tq: SHEET_QUERY,
    tqx: `out:json;responseHandler:${callbackName}`,
    _: String(Date.now())
  });

  script.src = `${SHEET_BASE}?${params.toString()}`;
  script.onerror = () => {
    cleanup();
    $("stockSyncText").textContent =
      "庫存連線失敗；品項清單仍可正常使用。";
  };

  document.body.appendChild(script);
}

function dateQuestionFields(entry, value, label){
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!match) throw new Error(`${label}必須是完整日期。`);
  const y=Number(match[1]), m=Number(match[2]), d=Number(match[3]);
  const check=new Date(0);
  check.setUTCFullYear(y,m-1,d);
  if(check.getUTCFullYear()!==y || check.getUTCMonth()!==m-1 || check.getUTCDate()!==d) throw new Error(`${label}不是有效日期。`);
  return {[entry+"_year"]:String(y),[entry+"_month"]:String(m),[entry+"_day"]:String(d)};
}

function submissionFields(record){
  const value = String(record.expiry || "");
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!match) throw new Error(`${record.item} 的效期必須是完整日期；Google 表單不接受「未記效期」或「待填」。`);
  const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
  const parsed = new Date(0);
  parsed.setUTCHours(0,0,0,0);
  parsed.setUTCFullYear(y,m-1,d);
  if(parsed.getUTCFullYear()!==y || parsed.getUTCMonth()!==m-1 || parsed.getUTCDate()!==d){
    throw new Error(`${record.item} 的效期不是有效日期。`);
  }
  return {
    ...dateQuestionFields(ENTRY.date, record.date, "日期"),
    [ENTRY.item]: record.item,
    [ENTRY.type]: record.type,
    [ENTRY.person]: record.person,
    [ENTRY.qty]: record.qty,
    [ENTRY.customer]: record.customer,
    [ENTRY.content]: record.content,
    [ENTRY.note]: record.note,
    [ENTRY.paymentNote]: record.paymentNote,
    // Google Forms DATE question: submit separate date components.
    [ENTRY.expiry + "_year"]: String(y),
    [ENTRY.expiry + "_month"]: String(m),
    [ENTRY.expiry + "_day"]: String(d)
  };
}

function responseBox(){
  let box = $("googleResponses");
  if(!box){
    box = document.createElement("div");
    box.id = "googleResponses";
    $("statusBox").insertAdjacentElement("afterend", box);
  }
  return box;
}

function submitOne(record){
  return new Promise((resolve, reject) => {
    let fields;
    try{ fields = submissionFields(record); }catch(err){ reject(err); return; }
    const target = "googleReply_" + Date.now() + "_" + Math.random().toString(36).slice(2);
    const details = document.createElement("details");
    details.style.margin = "12px 18px";
    const summary = document.createElement("summary");
    summary.textContent = `${record.item}：正在送出（可展開查看 Google 回應）`;
    const frame = document.createElement("iframe");
    frame.name = target;
    frame.title = `${record.item} 的 Google 表單回應`;
    frame.style.cssText = "width:100%;height:340px;border:1px solid #d0d7de;";
    details.append(summary, frame);
    const form = document.createElement("form");
    form.method = "POST";
    form.action = FORM_URL;
    form.target = target;
    form.style.display = "none";

    Object.entries(fields).forEach(([name, value]) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value ?? "";
      form.appendChild(input);
    });

    document.body.appendChild(form);

    let finished = false;
    const finish = received => {
      if(finished) return;
      finished = true;
      clearTimeout(timer);
      summary.textContent = `${record.item}：${received ? "已載入 Google 回應，請展開確認是否收件" : "回應尚未載入，請核對 Sheet 後再決定是否重送"}`;
      form.remove();
      resolve({received});
    };
    const timer = setTimeout(() => finish(false), 20000);
    // Wait for the initial about:blank load, then listen for the POST response.
    frame.onload = () => {
      if(finished) return;
      frame.onload = () => finish(true);
      try{ form.submit(); }catch(err){
        clearTimeout(timer); finished = true; form.remove();
        summary.textContent = `${record.item}：送出失敗`;
        reject(err);
      }
    };
    responseBox().appendChild(details);
  });
}

$("recordForm").addEventListener("submit", async e => {
  e.preventDefault();

  const names = [...SELECTED];
  if(!names.length){
    alert("請至少選擇一個品項。");
    return;
  }

  if(!$("person").value){
    alert("請選擇負責人。");
    return;
  }

  const qtyMap = {};
  const expiryMap = {};
  let invalid = false;

  document.querySelectorAll(".selected-qty").forEach(input => {
    const qty = Number(input.value);
    if(!(qty > 0)) invalid = true;
    qtyMap[input.dataset.name] = qty;
  });

  document.querySelectorAll(".selected-expiry").forEach(input => {
    const value = String(input.value || "").trim();
    if(!value) invalid = true;
    expiryMap[input.dataset.name] = value;
  });

  if(invalid){
    alert("每個已選品項都要填數量與效期。");
    return;
  }

  if($("type").value === "領出"){
    for(const name of names){
      const expiry = expiryMap[name];
      const lookupExpiry = expiry === "未記效期" ? "" : expiry;
      const current = batchStock(name, lookupExpiry);

      if(Number.isFinite(current) && qtyMap[name] > current){
        alert(`${name}｜效期 ${expiry} 目前庫存 ${current}，領出數量不可填 ${qtyMap[name]}。`);
        return;
      }
    }
  }

  let paymentNote;
  try{
    paymentNote = paymentNoteValue($("paymentStatus").value, $("paymentDate").value);
  }catch(err){
    alert(err.message);
    return;
  }

  const common = {
    date: $("date").value,
    type: $("type").value,
    person: $("person").value,
    customer: $("customer").value.trim(),
    content: $("content").value.trim(),
    note: $("note").value.trim(),
    paymentNote
  };

  const batch = names.map(name => ({
    ...common,
    item: name,
    qty: qtyMap[name],
    expiry: expiryMap[name]
  }));

  try{ batch.forEach(submissionFields); }catch(err){ alert(err.message); return; }
  responseBox().replaceChildren();

  const btn = $("submitBtn");
  btn.disabled = true;
  $("statusBox").innerHTML =
    `<span class="status-warn">正在送出 ${batch.length} 筆…</span>`;

  let sent = 0;

  try{
    for(const row of batch){
      btn.textContent = `送出中 ${sent + 1}/${batch.length}`;
      await submitOne(row);
      sent++;
    }

    $("statusBox").innerHTML =
      `<span class="status-warn">已執行 ${sent} 筆送出，請展開下方 Google 回應頁確認收件，再核對 Sheet。程式無法跨網站讀取收件結果。</span>`;

    SELECTED.clear();
    $("paymentStatus").value = "";
    syncPaymentFields();
    renderPicker();
    renderSelected();

    setTimeout(loadStock, 3000);
  }catch(err){
    console.error(err);
    $("statusBox").innerHTML =
      `<span class="status-error">送出中斷，已完成 ${sent}/${batch.length} 筆。</span>`;
  }finally{
    btn.disabled = false;
    btn.textContent = "送出到 Google Form";
  }
});

init();
