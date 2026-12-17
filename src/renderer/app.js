
const $ = (selector) => document.querySelector(selector);

let products = [];
let editingProductId = null;
let currentPage = 1;
const PAGE_SIZE = 50;
let sortKey = "id";
let sortDir = "desc";

const CATEGORIES_KEY = "inventory.categories";
const DEFAULT_CATEGORIES = ["General", "Abarrotes", "Bebidas", "Lácteos", "Limpieza"];

// ============================================================
// Ventas: persistencia local para reflejar "Ventas de hoy"
// ============================================================
const SALES_KEY = "inventory.sales";

function loadSales() {
  try {
    const stored = JSON.parse(localStorage.getItem(SALES_KEY) || "[]");
    if (Array.isArray(stored)) return stored;
  } catch (error) {
    console.warn("[loadSales] No se pudo leer localStorage:", error);
  }
  return [];
}

function saveSales(sales) {
  try {
    localStorage.setItem(SALES_KEY, JSON.stringify(sales));
  } catch (error) {
    console.warn("[saveSales] No se pudo guardar en localStorage:", error);
  }
}

function recordSale({ total, method, items }) {
  const sales = loadSales();
  const itemsDetail = Array.isArray(items)
    ? items.map(({ product, qty }) => ({
        id: product?.id ?? null,
        name: product?.name || "Producto",
        qty: Number(qty) || 0,
        unit: product?.unit === "kg" ? "kg" : "un.",
        price: Number(product?.sale_price) || 0
      }))
    : [];
  sales.push({
    id: Date.now(),
    date: new Date().toISOString(),
    total: Number(total) || 0,
    method: method || "efectivo",
    items: itemsDetail.length,
    itemsDetail
  });
  saveSales(sales);
}

function getTodaySalesTotal() {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  return loadSales()
    .filter(sale => String(sale.date || "").slice(0, 10) === today)
    .reduce((sum, sale) => sum + (Number(sale.total) || 0), 0);
}

// ============================================================
// Registro de movimientos (entradas y salidas de productos)
// ============================================================
const MOVEMENTS_KEY = "inventory.movements";
const MOVEMENTS_PAGE_SIZE = 25;

let movementsPage = 1;

function loadMovements() {
  try {
    const stored = JSON.parse(localStorage.getItem(MOVEMENTS_KEY) || "[]");
    if (Array.isArray(stored)) return stored;
  } catch (error) {
    console.warn("[loadMovements] No se pudo leer localStorage:", error);
  }
  return [];
}

function saveMovements(movements) {
  try {
    localStorage.setItem(MOVEMENTS_KEY, JSON.stringify(movements));
  } catch (error) {
    console.warn("[saveMovements] No se pudo guardar en localStorage:", error);
  }
}

function recordMovement({ productName, type, quantity, unit, reason }) {
  const movements = loadMovements();
  movements.push({
    id: Date.now() + Math.random(),
    date: new Date().toISOString(),
    productName: String(productName || "Producto"),
    type: type === "salida" ? "salida" : "entrada",
    quantity: Number(quantity) || 0,
    unit: unit === "kg" ? "kg" : "un.",
    reason: String(reason || "")
  });
  saveMovements(movements);
}

function formatMovementDate(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("es-CL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch (_) {
    return "—";
  }
}

function renderMovements() {
  const table = $("#movimientos-table");
  if (!table) return;

  const typeFilter = $("#mov-filter-type")?.value || "";
  const searchInput = $("#mov-search");
  const query = (searchInput?.value || "").trim().toLocaleLowerCase("es-CL");

  const all = loadMovements().slice().sort((a, b) => {
    return new Date(b.date).getTime() - new Date(a.date).getTime();
  });

  const filtered = all.filter(m => {
    if (typeFilter && m.type !== typeFilter) return false;
    if (!query) return true;
    const haystack = `${m.productName || ""} ${m.reason || ""}`.toLocaleLowerCase("es-CL");
    return haystack.includes(query);
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / MOVEMENTS_PAGE_SIZE));

  if (movementsPage > totalPages) movementsPage = totalPages;
  if (movementsPage < 1) movementsPage = 1;

  const start = (movementsPage - 1) * MOVEMENTS_PAGE_SIZE;
  const pageItems = filtered.slice(start, start + MOVEMENTS_PAGE_SIZE);

  const countEl = $("#movimientos-count");
  if (countEl) {
    countEl.textContent = `${total} ${total === 1 ? "movimiento" : "movimientos"}`;
  }

  const pageInfo = $("#movimientos-page-info");
  if (pageInfo) {
    pageInfo.textContent = total
      ? `Página ${movementsPage} de ${totalPages}`
      : "Página 1";
  }

  const prevBtn = $("#movimientos-prev");
  const nextBtn = $("#movimientos-next");
  if (prevBtn) prevBtn.disabled = movementsPage <= 1;
  if (nextBtn) nextBtn.disabled = movementsPage >= totalPages;

  table.innerHTML = pageItems.length
    ? pageItems.map(m => {
        const isEntrada = m.type === "entrada";
        const badgeClass = isEntrada ? "mov-badge-entrada" : "mov-badge-salida";
        const sign = isEntrada ? "+" : "−";
        const qty = Number(m.quantity).toLocaleString("es-CL", { maximumFractionDigits: 3 });

        return `
          <tr class="transition odd:bg-white even:bg-slate-50 hover:bg-indigo-50">
            <td class="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">
              ${escapeHtml(formatMovementDate(m.date))}
            </td>
            <td class="px-5 py-3">
              <p class="font-semibold text-slate-900">${escapeHtml(m.productName)}</p>
            </td>
            <td class="px-5 py-3">
              <span class="mov-badge ${badgeClass}">
                ${isEntrada ? "▲ Entrada" : "▼ Salida"}
              </span>
            </td>
            <td class="px-5 py-3 font-semibold ${isEntrada ? "text-emerald-700" : "text-red-600"}">
              ${sign}${qty} <span class="text-xs font-normal text-slate-500">${escapeHtml(m.unit)}</span>
            </td>
            <td class="px-5 py-3 text-slate-600">
              ${escapeHtml(m.reason || "—")}
            </td>
          </tr>
        `;
      }).join("")
    : `
      <tr>
        <td colspan="5" class="px-5 py-12 text-center">
          <p class="text-base font-semibold text-slate-700">Sin movimientos registrados</p>
          <p class="mt-1 text-sm text-slate-500">
            Los movimientos aparecerán aquí cuando agregues, edites o vendas productos.
          </p>
        </td>
      </tr>
    `;
}

// ============================================================
// Caja (apertura, cierre y movimientos manuales)
// ============================================================
const CASH_KEY = "inventory.cash";

function loadCash() {
  try {
    const stored = JSON.parse(localStorage.getItem(CASH_KEY) || "null");
    if (stored && typeof stored === "object") {
      return {
        current: stored.current || null,
        history: Array.isArray(stored.history) ? stored.history : []
      };
    }
  } catch (error) {
    console.warn("[loadCash] No se pudo leer localStorage:", error);
  }
  return { current: null, history: [] };
}

function saveCash(cash) {
  try {
    localStorage.setItem(CASH_KEY, JSON.stringify(cash));
  } catch (error) {
    console.warn("[saveCash] No se pudo guardar en localStorage:", error);
  }
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function getCashSummary() {
  const cash = loadCash();
  const today = todayISO();

  // Ventas en efectivo de hoy
  const sales = loadSales().filter(s => String(s.date || "").slice(0, 10) === today);
  const cashSales = sales
    .filter(s => (s.method || "efectivo") === "efectivo")
    .reduce((sum, s) => sum + (Number(s.total) || 0), 0);

  // Pagos de clientes de hoy (entran a caja)
  const payments = loadClientMovements()
    .filter(m => m.type === "pago" && String(m.date || "").slice(0, 10) === today)
    .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);

  // Movimientos manuales de hoy
  const manual = (cash.current?.movements || [])
    .filter(m => String(m.date || "").slice(0, 10) === today);

  const manualIncome = manual
    .filter(m => m.type === "ingreso")
    .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
  const manualExpense = manual
    .filter(m => m.type === "egreso")
    .reduce((sum, m) => sum + (Number(m.amount) || 0), 0);

  const initial = Number(cash.current?.initialAmount) || 0;
  const expected = initial + cashSales + payments + manualIncome - manualExpense;

  return {
    cash,
    isOpen: !!cash.current && cash.current.date === today,
    initial,
    cashSales,
    payments,
    manualIncome,
    manualExpense,
    expected,
    manualMovements: manual
  };
}

function renderCash() {
  const statusText = $("#cash-status-text");
  const openBtn = $("#cash-open-btn");
  const closeBtn = $("#cash-close-btn");
  const addBtn = $("#cash-add-movement-btn");

  const summary = getCashSummary();

  if (statusText) {
    if (summary.isOpen) {
      statusText.textContent = `Caja abierta hoy · Monto inicial: ${money(summary.initial)}`;
    } else if (summary.cash.current) {
      statusText.textContent = `Caja cerrada. Último cierre: ${summary.cash.current.date}`;
    } else {
      statusText.textContent = "Caja cerrada. Abre la caja para comenzar el día.";
    }
  }

  if (openBtn) openBtn.classList.toggle("hidden", summary.isOpen);
  if (closeBtn) closeBtn.classList.toggle("hidden", !summary.isOpen);
  if (addBtn) addBtn.disabled = !summary.isOpen;

  const setKpi = (id, value) => {
    const el = $(id);
    if (el) el.textContent = money(value);
  };
  const totalIncome = summary.cashSales + summary.payments + summary.manualIncome;
  setKpi("#cash-kpi-initial", summary.initial);
  setKpi("#cash-kpi-income", totalIncome);
  setKpi("#cash-kpi-expected", summary.expected);

  // Tabla de movimientos del día (simplificada: Tipo, Motivo, Monto)
  const movTable = $("#cash-movements-table");
  if (movTable) {
    const rows = [];

    if (summary.cashSales > 0) {
      rows.push({
        type: "ingreso",
        reason: "Ventas en efectivo",
        amount: summary.cashSales
      });
    }

    if (summary.payments > 0) {
      rows.push({
        type: "ingreso",
        reason: "Pagos de clientes",
        amount: summary.payments
      });
    }

    summary.manualMovements.forEach(m => {
      rows.push({
        type: m.type,
        reason: m.reason || "—",
        amount: Number(m.amount) || 0
      });
    });

    movTable.innerHTML = rows.length
      ? rows.map(r => {
          const isIngreso = r.type === "ingreso";
          const badge = isIngreso
            ? `<span class="mov-badge mov-badge-entrada">Ingreso</span>`
            : `<span class="mov-badge mov-badge-salida">Egreso</span>`;
          const sign = isIngreso ? "+" : "−";
          const color = isIngreso ? "text-emerald-700" : "text-red-600";
          return `
            <tr>
              <td class="py-2">${badge}</td>
              <td class="py-2 text-slate-700">${escapeHtml(r.reason)}</td>
              <td class="py-2 text-right font-semibold ${color}">${sign}${money(r.amount)}</td>
            </tr>
          `;
        }).join("")
      : `<tr><td colspan="3" class="py-8 text-center text-sm text-slate-500">Sin movimientos hoy.</td></tr>`;
  }

  // Historial de cierres (simplificado: Fecha, Esperado, Contado, Diferencia)
  const histTable = $("#cash-history-table");
  if (histTable) {
    const history = summary.cash.history.slice().reverse();
    histTable.innerHTML = history.length
      ? history.map(h => {
          const diff = Number(h.difference) || 0;
          const diffColor = diff === 0
            ? "text-slate-700"
            : diff > 0
              ? "text-emerald-700"
              : "text-red-600";
          return `
            <tr>
              <td class="py-2 text-xs text-slate-600 whitespace-nowrap">${escapeHtml(h.date)}</td>
              <td class="py-2 text-right text-slate-700">${money(h.expected)}</td>
              <td class="py-2 text-right text-slate-700">${money(h.counted)}</td>
              <td class="py-2 text-right font-semibold ${diffColor}">${diff > 0 ? "+" : ""}${money(diff)}</td>
            </tr>
          `;
        }).join("")
      : `<tr><td colspan="4" class="py-8 text-center text-sm text-slate-500">Sin cierres registrados.</td></tr>`;
  }
}

function openCashMovementModal() {
  const modal = $("#cash-movement-modal");
  const form = $("#cash-movement-form");
  if (!modal || !form) return;

  form.reset();
  $("#cash-movement-type").value = "ingreso";
  document.querySelectorAll(".cash-type-option").forEach(btn => {
    const active = btn.dataset.cashType === "ingreso";
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
    btn.classList.toggle("border-emerald-500", active);
    btn.classList.toggle("bg-emerald-50", active);
    btn.classList.toggle("text-emerald-700", active);
    btn.classList.toggle("border-slate-300", !active);
    btn.classList.toggle("bg-white", !active);
    btn.classList.toggle("text-slate-700", !active);
  });

  modal.classList.remove("hidden");
  modal.classList.add("flex");
  document.body.style.overflow = "hidden";

  $("#cash-movement-amount")?.focus();
}

function closeCashMovementModal() {
  const modal = $("#cash-movement-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  document.body.style.overflow = "";
}

// ============================================================
// Clientes y fiados (persistencia local)
// ============================================================
const CLIENTS_KEY = "inventory.clients";
const CLIENT_MOVEMENTS_KEY = "inventory.clientMovements";
const CLIENTS_PAGE_SIZE = 25;

let clientsPage = 1;
let editingClientId = null;

function loadClients() {
  try {
    const stored = JSON.parse(localStorage.getItem(CLIENTS_KEY) || "[]");
    if (Array.isArray(stored)) return stored;
  } catch (error) {
    console.warn("[loadClients] No se pudo leer localStorage:", error);
  }
  return [];
}

function saveClients(clients) {
  try {
    localStorage.setItem(CLIENTS_KEY, JSON.stringify(clients));
  } catch (error) {
    console.warn("[saveClients] No se pudo guardar en localStorage:", error);
  }
}

function loadClientMovements() {
  try {
    const stored = JSON.parse(localStorage.getItem(CLIENT_MOVEMENTS_KEY) || "[]");
    if (Array.isArray(stored)) return stored;
  } catch (error) {
    console.warn("[loadClientMovements] No se pudo leer localStorage:", error);
  }
  return [];
}

function saveClientMovements(movements) {
  try {
    localStorage.setItem(CLIENT_MOVEMENTS_KEY, JSON.stringify(movements));
  } catch (error) {
    console.warn("[saveClientMovements] No se pudo guardar en localStorage:", error);
  }
}

function getClientBalance(clientId) {
  return loadClientMovements()
    .filter(m => Number(m.clientId) === Number(clientId))
    .reduce((sum, m) => {
      const amount = Number(m.amount) || 0;
      return m.type === "pago" ? sum - amount : sum + amount;
    }, 0);
}

function recordClientMovement({ clientId, type, amount, note }) {
  const movements = loadClientMovements();
  movements.push({
    id: Date.now() + Math.random(),
    clientId: Number(clientId),
    date: new Date().toISOString(),
    type: type === "pago" ? "pago" : "fiado",
    amount: Number(amount) || 0,
    note: String(note || "")
  });
  saveClientMovements(movements);
}

function formatClientDate(iso) {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("es-CL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch (_) {
    return "—";
  }
}

function renderClients() {
  const table = $("#clients-table");
  if (!table) return;

  const searchInput = $("#client-search");
  const query = (searchInput?.value || "").trim().toLocaleLowerCase("es-CL");

  const all = loadClients().slice().sort((a, b) => {
    return String(a.name || "").localeCompare(String(b.name || ""), "es-CL");
  });

  const filtered = all.filter(c => {
    if (!query) return true;
    const haystack = `${c.name || ""} ${c.phone || ""}`.toLocaleLowerCase("es-CL");
    return haystack.includes(query);
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / CLIENTS_PAGE_SIZE));

  if (clientsPage > totalPages) clientsPage = totalPages;
  if (clientsPage < 1) clientsPage = 1;

  const start = (clientsPage - 1) * CLIENTS_PAGE_SIZE;
  const pageItems = filtered.slice(start, start + CLIENTS_PAGE_SIZE);

  const countEl = $("#clients-count");
  if (countEl) {
    countEl.textContent = `${total} ${total === 1 ? "cliente" : "clientes"}`;
  }

  const pageInfo = $("#clients-page-info");
  if (pageInfo) {
    pageInfo.textContent = total
      ? `Página ${clientsPage} de ${totalPages}`
      : "Página 1";
  }

  const prevBtn = $("#clients-prev");
  const nextBtn = $("#clients-next");
  if (prevBtn) prevBtn.disabled = clientsPage <= 1;
  if (nextBtn) nextBtn.disabled = clientsPage >= totalPages;

  table.innerHTML = pageItems.length
    ? pageItems.map(c => {
        const balance = getClientBalance(c.id);
        const hasDebt = balance > 0;
        const badgeClass = hasDebt
          ? "bg-amber-100 text-amber-800"
          : "bg-emerald-100 text-emerald-800";

        return `
          <tr class="transition odd:bg-white even:bg-slate-50 hover:bg-indigo-50">
            <td class="px-5 py-3">
              <p class="font-semibold text-slate-900">${escapeHtml(c.name)}</p>
              ${c.notes ? `<p class="mt-0.5 text-xs text-slate-500">${escapeHtml(c.notes)}</p>` : ""}
            </td>
            <td class="px-5 py-3 text-slate-700">${escapeHtml(c.phone || "—")}</td>
            <td class="px-5 py-3 font-semibold ${hasDebt ? "text-amber-700" : "text-slate-700"}">
              ${money(balance)}
            </td>
            <td class="px-5 py-3">
              <span class="inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${badgeClass}">
                ${hasDebt ? "Con deuda" : "Al día"}
              </span>
            </td>
            <td class="px-5 py-3">
              <div class="flex flex-wrap items-center gap-1.5">
                <button data-client-action="fiado" data-id="${c.id}"
                  class="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50">
                  Fiar
                </button>
                <button data-client-action="pago" data-id="${c.id}"
                  class="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
                  Pago
                </button>
                <button data-client-action="history" data-id="${c.id}"
                  class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  Historial
                </button>
                <button data-client-action="edit" data-id="${c.id}"
                  class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  Editar
                </button>
                <button data-client-action="delete" data-id="${c.id}"
                  class="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50">
                  Eliminar
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join("")
    : `
      <tr>
        <td colspan="5" class="px-5 py-12 text-center">
          <p class="text-base font-semibold text-slate-700">Sin clientes registrados</p>
          <p class="mt-1 text-sm text-slate-500">
            Usa el botón <span class="font-semibold text-indigo-600">"Nuevo cliente"</span> para agregar tu primer cliente.
          </p>
        </td>
      </tr>
    `;
}

function openClientModal(client = null) {
  const modal = $("#client-modal");
  const form = $("#client-form");
  if (!modal || !form) return;

  form.reset();
  editingClientId = client ? client.id : null;

  const title = $("#client-modal-title");
  if (title) title.textContent = client ? "Editar cliente" : "Nuevo cliente";

  if (client) {
    form.elements.name.value = client.name || "";
    form.elements.phone.value = client.phone || "";
    form.elements.notes.value = client.notes || "";
  }

  modal.classList.remove("hidden");
  modal.classList.add("flex");
  document.body.style.overflow = "hidden";

  if (form.elements.name) {
    form.elements.name.focus();
    form.elements.name.select();
  }
}

function closeClientModal() {
  const modal = $("#client-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  document.body.style.overflow = "";
  editingClientId = null;
}

function openClientMovementModal(clientId, type) {
  const modal = $("#client-movement-modal");
  const form = $("#client-movement-form");
  if (!modal || !form) return;

  const client = loadClients().find(c => Number(c.id) === Number(clientId));
  if (!client) {
    toast("Cliente no encontrado.");
    return;
  }

  form.reset();
  $("#client-movement-client-id").value = client.id;
  $("#client-movement-type").value = type;

  const title = $("#client-movement-title");
  const subtitle = $("#client-movement-subtitle");
  const submit = $("#client-movement-submit");

  if (type === "pago") {
    if (title) title.textContent = "Registrar pago";
    if (subtitle) subtitle.textContent = `Cliente: ${client.name} · Saldo actual: ${money(getClientBalance(client.id))}`;
    if (submit) submit.textContent = "Registrar pago";
  } else {
    if (title) title.textContent = "Registrar fiado";
    if (subtitle) subtitle.textContent = `Cliente: ${client.name} · Saldo actual: ${money(getClientBalance(client.id))}`;
    if (submit) submit.textContent = "Registrar fiado";
  }

  modal.classList.remove("hidden");
  modal.classList.add("flex");
  document.body.style.overflow = "hidden";

  const amountInput = $("#client-movement-amount");
  if (amountInput) {
    amountInput.focus();
    amountInput.select();
  }
}

function closeClientMovementModal() {
  const modal = $("#client-movement-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  document.body.style.overflow = "";
}

function openClientHistoryModal(clientId) {
  const modal = $("#client-history-modal");
  const body = $("#client-history-body");
  if (!modal || !body) return;

  const client = loadClients().find(c => Number(c.id) === Number(clientId));
  if (!client) {
    toast("Cliente no encontrado.");
    return;
  }

  const title = $("#client-history-title");
  const subtitle = $("#client-history-subtitle");
  if (title) title.textContent = `Historial de ${client.name}`;
  if (subtitle) subtitle.textContent = `Saldo actual: ${money(getClientBalance(client.id))}`;

  const movements = loadClientMovements()
    .filter(m => Number(m.clientId) === Number(clientId))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  body.innerHTML = movements.length
    ? movements.map(m => {
        const isPago = m.type === "pago";
        const sign = isPago ? "−" : "+";
        const color = isPago ? "text-emerald-700" : "text-amber-700";
        const badge = isPago
          ? `<span class="mov-badge mov-badge-entrada">Pago</span>`
          : `<span class="mov-badge mov-badge-salida">Fiado</span>`;

        return `
          <div class="mb-2 flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                ${badge}
                <span class="text-xs text-slate-500">${escapeHtml(formatClientDate(m.date))}</span>
              </div>
              ${m.note ? `<p class="mt-1 text-sm text-slate-700">${escapeHtml(m.note)}</p>` : ""}
            </div>
            <p class="shrink-0 text-sm font-semibold ${color}">${sign}${money(m.amount)}</p>
          </div>
        `;
      }).join("")
    : `<p class="py-8 text-center text-sm text-slate-500">Sin movimientos registrados.</p>`;

  modal.classList.remove("hidden");
  modal.classList.add("flex");
  document.body.style.overflow = "hidden";
}

function closeClientHistoryModal() {
  const modal = $("#client-history-modal");
  if (!modal) return;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  document.body.style.overflow = "";
}

function loadCategories() {
  try {
    const stored = JSON.parse(localStorage.getItem(CATEGORIES_KEY) || "[]");
    if (Array.isArray(stored) && stored.length) return stored;
  } catch (error) {
    console.warn("[loadCategories] No se pudo leer localStorage:", error);
  }
  return [...DEFAULT_CATEGORIES];
}

function saveCategories(categories) {
  try {
    localStorage.setItem(CATEGORIES_KEY, JSON.stringify(categories));
  } catch (error) {
    console.warn("[saveCategories] No se pudo guardar en localStorage:", error);
  }
}

function renderCategoryOptions(selected = "") {
  const select = $("#product-category");
  if (!select) return;

  const categories = loadCategories();
  const current = selected || select.value;

  select.innerHTML = `
    <option value="">Selecciona una categoría</option>
    ${categories.map(cat => `
      <option value="${escapeHtml(cat)}" ${cat === current ? "selected" : ""}>
        ${escapeHtml(cat)}
      </option>
    `).join("")}
  `;
}

const money = (value) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0
  }).format(value || 0);

// ============================================================
// Animación de números (contador) para las stat-cards
// ============================================================
const prefersReducedMotion =
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function animateNumber(element, from, to, formatter, duration = 500) {
  if (!element) return;

  if (prefersReducedMotion || from === to) {
    element.textContent = formatter(to);
    return;
  }

  const start = performance.now();
  const delta = to - from;

  function tick(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    // easeOutCubic
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = from + delta * eased;
    element.textContent = formatter(current);

    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      element.textContent = formatter(to);
    }
  }

  requestAnimationFrame(tick);
}

// Cachea el último valor mostrado para animar desde ahí
const lastStatValues = {
  products: 0,
  lowStock: 0,
  stockValue: 0,
  todaySales: 0
};

// ============================================================
// Detalle desplegable de las stat-cards
// ============================================================
function updateStatDetails(stats, todaySalesTotal) {
  const lowStockProducts = products.filter(p => Number(p.stock) <= 5);
  const totalProducts = products.length;
  const totalStockUnits = products.reduce((sum, p) => sum + (Number(p.stock) || 0), 0);
  const totalStockValue = products.reduce(
    (sum, p) => sum + (Number(p.stock) || 0) * (Number(p.cost_price) || 0),
    0
  );
  const totalSaleValue = products.reduce(
    (sum, p) => sum + (Number(p.stock) || 0) * (Number(p.sale_price) || 0),
    0
  );
  const potentialProfit = totalSaleValue - totalStockValue;

  const sales = loadSales();
  const today = new Date().toISOString().slice(0, 10);
  const todaySales = sales.filter(s => String(s.date || "").slice(0, 10) === today);
  const todayCount = todaySales.length;
  const byMethod = todaySales.reduce((acc, s) => {
    const m = s.method || "efectivo";
    acc[m] = (acc[m] || 0) + (Number(s.total) || 0);
    return acc;
  }, {});

  const details = {
    products: `
      <div class="stat-detail-row">
        <span class="stat-detail-label">Total en catálogo</span>
        <span class="stat-detail-value">${totalProducts.toLocaleString("es-CL")}</span>
      </div>
      <div class="stat-detail-row">
        <span class="stat-detail-label">Unidades en stock</span>
        <span class="stat-detail-value">${totalStockUnits.toLocaleString("es-CL", { maximumFractionDigits: 3 })}</span>
      </div>
      <div class="stat-detail-row">
        <span class="stat-detail-label">Categorías activas</span>
        <span class="stat-detail-value">${new Set(products.map(p => p.category).filter(Boolean)).size}</span>
      </div>
      <p class="stat-detail-hint">Haz clic de nuevo para cerrar.</p>
    `,
    "low-stock": `
      <div class="stat-detail-row">
        <span class="stat-detail-label">Productos con stock ≤ 5</span>
        <span class="stat-detail-value">${lowStockProducts.length}</span>
      </div>
      ${lowStockProducts.slice(0, 3).map(p => `
        <div class="stat-detail-row">
          <span class="stat-detail-label truncate">${escapeHtml(p.name)}</span>
          <span class="stat-detail-value">${Number(p.stock).toLocaleString("es-CL", { maximumFractionDigits: 3 })} ${p.unit === "kg" ? "kg" : "un."}</span>
        </div>
      `).join("")}
      ${lowStockProducts.length > 3 ? `<p class="stat-detail-hint">y ${lowStockProducts.length - 3} más...</p>` : ""}
      ${lowStockProducts.length === 0 ? `<p class="stat-detail-hint">Todo el inventario está sobre el umbral.</p>` : ""}
    `,
    "stock-value": `
      <div class="stat-detail-row">
        <span class="stat-detail-label">Valor a costo</span>
        <span class="stat-detail-value">${money(totalStockValue)}</span>
      </div>
      <div class="stat-detail-row">
        <span class="stat-detail-label">Valor a venta</span>
        <span class="stat-detail-value">${money(totalSaleValue)}</span>
      </div>
      <div class="stat-detail-row">
        <span class="stat-detail-label">Ganancia potencial</span>
        <span class="stat-detail-value ${potentialProfit >= 0 ? "text-emerald-700" : "text-red-600"}">${money(potentialProfit)}</span>
      </div>
      <p class="stat-detail-hint">Calculado sobre el stock actual.</p>
    `,
    sales: `
      <div class="stat-detail-row">
        <span class="stat-detail-label">Ventas registradas hoy</span>
        <span class="stat-detail-value">${todayCount}</span>
      </div>
      <div class="stat-detail-row">
        <span class="stat-detail-label">Efectivo</span>
        <span class="stat-detail-value">${money(byMethod.efectivo || 0)}</span>
      </div>
      <div class="stat-detail-row">
        <span class="stat-detail-label">Débito</span>
        <span class="stat-detail-value">${money(byMethod.debito || 0)}</span>
      </div>
      <div class="stat-detail-row">
        <span class="stat-detail-label">Transferencia</span>
        <span class="stat-detail-value">${money(byMethod.transferencia || 0)}</span>
      </div>
      <p class="stat-detail-hint">Total del día: ${money(todaySalesTotal)}</p>
    `
  };

  document.querySelectorAll(".stat-detail").forEach(el => {
    const key = el.dataset.detail;
    if (details[key]) el.innerHTML = details[key];
  });
}

function updateStatCard(cardSelector, valueSelector, newValue, formatter, key) {
  const card = document.querySelector(cardSelector);
  const valueEl = document.querySelector(valueSelector);
  if (!valueEl) return;

  const previous = lastStatValues[key] ?? 0;
  lastStatValues[key] = newValue;

  // Quita el skeleton si estaba presente
  const skeleton = valueEl.querySelector(".skeleton");
  if (skeleton) skeleton.remove();

  animateNumber(valueEl, previous, newValue, formatter);

  // Pulso visual en la card
  if (card && !prefersReducedMotion) {
    card.classList.remove("is-updating");
    // Forzar reflow para reiniciar la animación
    void card.offsetWidth;
    card.classList.add("is-updating");
    setTimeout(() => card.classList.remove("is-updating"), 650);
  }
}

function confirmDialog(message, { title = "Confirmar acción", acceptText = "Eliminar" } = {}) {
  return new Promise(resolve => {
    const modal = $("#confirm-modal");
    const titleEl = $("#confirm-modal-title");
    const msgEl = $("#confirm-modal-message");
    const acceptBtn = $("#confirm-accept");
    const cancelBtn = $("#confirm-cancel");

    if (!modal || !acceptBtn || !cancelBtn) {
      // Fallback al confirm nativo si falta el modal
      resolve(window.confirm(message));
      return;
    }

    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    acceptBtn.textContent = acceptText;

    let resolved = false;

    const cleanup = (result) => {
      if (resolved) return;
      resolved = true;
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      modal.style.display = "";
      acceptBtn.removeEventListener("click", onAccept);
      cancelBtn.removeEventListener("click", onCancel);
      modal.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKey);
      resolve(result);
    };

    const onAccept = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => { if (e.target === modal) cleanup(false); };
    const onKey = (e) => { if (e.key === "Escape") cleanup(false); };

    acceptBtn.addEventListener("click", onAccept);
    cancelBtn.addEventListener("click", onCancel);
    modal.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey);

    // Fuerza la visibilidad del modal (por si el CSS de Tailwind no aplica flex)
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    modal.style.display = "flex";

    acceptBtn.focus();
  });
}

function toast(message) {
  const element = $("#toast");
  if (!element) return;

  element.textContent = message;
  element.classList.remove("hidden");

  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    element.classList.add("hidden");
  }, 3000);
}

function validateProductForm(form) {
  const name = form.elements.name?.value.trim();
  const category = form.elements.category?.value.trim();
  const cost = form.elements.cost_price?.value;
  const sale = form.elements.sale_price?.value;
  const stock = form.elements.stock?.value;
  const minStock = form.elements.min_stock?.value;

  if (!name) {
    toast("Debes ingresar el nombre del producto.");
    form.elements.name?.focus();
    return false;
  }
  if (!category) {
    toast("Debes seleccionar una categoría.");
    form.elements.category?.focus();
    return false;
  }
  if (cost === "" || Number(cost) < 0) {
    toast("El costo debe ser un número mayor o igual a 0.");
    form.elements.cost_price?.focus();
    return false;
  }
  if (sale === "" || Number(sale) < 0) {
    toast("El precio de venta debe ser un número mayor o igual a 0.");
    form.elements.sale_price?.focus();
    return false;
  }
  if (stock === "" || Number(stock) < 0) {
    toast("La cantidad disponible debe ser mayor o igual a 0.");
    form.elements.stock?.focus();
    return false;
  }
  if (minStock === "" || Number(minStock) < 0) {
    toast("La alerta de reposición debe ser mayor o igual a 0.");
    form.elements.min_stock?.focus();
    return false;
  }

  return true;
}

function friendlyError(error) {
  const raw = String(error?.message || error || "").toLowerCase();

  if (raw.includes("unique") && raw.includes("barcode")) {
    return "Ya existe un producto con ese código de barras.";
  }
  if (raw.includes("unique") && raw.includes("name")) {
    return "Ya existe un producto con ese nombre.";
  }
  if (raw.includes("unique")) {
    return "Ya existe un registro con esos datos.";
  }
  if (raw.includes("not null") || raw.includes("constraint")) {
    return "Faltan datos obligatorios. Revisa el formulario.";
  }
  if (raw.includes("foreign key")) {
    return "El producto seleccionado ya no existe.";
  }
  if (raw.includes("no such") || raw.includes("sqlite")) {
    return "Ocurrió un problema al guardar. Intenta nuevamente.";
  }
  if (raw.includes("network") || raw.includes("fetch")) {
    return "No se pudo conectar con el sistema. Intenta nuevamente.";
  }

  return "No se pudo completar la acción. Revisa los datos e intenta nuevamente.";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function capitalizeWords(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/(^|\s|\/|-)(\p{L})/gu, (_, sep, letter) => sep + letter.toUpperCase());
}

function openModal(product = null) {
  const modal = $("#product-modal");
  const form = $("#product-form");

  if (!modal || !form) {
    console.error("[openModal] No se encontró el modal o el formulario.");
    return;
  }

  form.reset();
  editingProductId = product ? product.id : null;

  const title = $("#product-modal-title");
  if (title) {
    title.textContent = product
      ? "Editar producto"
      : "Agregar producto";
  }

  renderCategoryOptions(product ? product.category : "");

  const newCategoryWrapper = $("#new-category-wrapper");
  if (newCategoryWrapper) newCategoryWrapper.classList.add("hidden");

  if (product) {
    for (const field of [
      "name", "barcode", "category",
      "cost_price", "sale_price", "stock", "min_stock"
    ]) {
      if (form.elements[field]) {
        form.elements[field].value = product[field] ?? "";
      }
    }
  }

  setUnit(product ? product.unit : "unidad");

  modal.classList.remove("hidden");
  modal.classList.add("flex");
  document.body.style.overflow = "hidden";

  updateMargin();

  if (form.elements.name) {
    form.elements.name.focus();
    form.elements.name.select();
  }
}

function updateMargin() {
  const cost = Number($("#product-cost")?.value) || 0;
  const sale = Number($("#product-sale")?.value) || 0;
  const el = $("#product-margin");
  if (!el) return;

  if (sale <= 0 || cost <= 0) {
    el.innerHTML = `Margen: <span class="font-semibold text-slate-900">—</span>`;
    return;
  }

  const profit = sale - cost;
  const pct = (profit / cost) * 100;
  const color = profit >= 0 ? "text-emerald-700" : "text-red-700";

  el.innerHTML = `Margen: <span class="font-semibold ${color}">${money(profit)} (${pct.toFixed(1)}%)</span>`;
}

function updateStockUnit() {
  const unit = $("#product-unit")?.value === "kg" ? "kg" : "un.";
  const a = $("#product-stock-unit");
  const b = $("#product-min-stock-unit");
  if (a) a.textContent = unit;
  if (b) b.textContent = unit;
}

function setUnit(value) {
  const unit = value === "kg" ? "kg" : "unidad";
  const hidden = $("#product-unit");
  if (hidden) hidden.value = unit;

  document.querySelectorAll(".unit-option").forEach(btn => {
    const active = btn.dataset.unit === unit;
    btn.setAttribute("aria-checked", active ? "true" : "false");
    btn.classList.toggle("border-indigo-600", active);
    btn.classList.toggle("bg-indigo-50", active);
    btn.classList.toggle("border-slate-300", !active);
    btn.classList.toggle("bg-white", !active);

    const icon = btn.querySelector("span:first-child");
    if (icon) {
      icon.classList.toggle("bg-indigo-600", active);
      icon.classList.toggle("text-white", active);
      icon.classList.toggle("bg-slate-200", !active);
      icon.classList.toggle("text-slate-600", !active);
    }
  });

  updateStockUnit();
}

function closeModal() {
  const modal = $("#product-modal");
  if (!modal) return;

  modal.classList.add("hidden");
  modal.classList.remove("flex");
  document.body.style.overflow = "";
  editingProductId = null;
}

function renderProducts() {
  const searchInput = $("#search-products");
  const query = (searchInput?.value || "")
    .trim()
    .toLocaleLowerCase("es-CL");

  const filtered = products
    .filter(product => {
      if (!query) return true;
      const haystack = `${product.name || ""} ${product.barcode || ""} ${product.category || ""}`
        .toLocaleLowerCase("es-CL");
      return haystack.includes(query);
    })
    .sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1;

      if (sortKey === "status") {
        const aLow = Number(a.stock) <= 5 ? 1 : 0;
        const bLow = Number(b.stock) <= 5 ? 1 : 0;
        if (aLow !== bLow) return (aLow - bLow) * dir;
        return (Number(a.id) - Number(b.id)) * dir;
      }

      if (sortKey === "sale_price" || sortKey === "stock") {
        return (Number(a[sortKey]) - Number(b[sortKey])) * dir;
      }

      if (sortKey === "id") {
        return (Number(a.id) - Number(b.id)) * dir;
      }

      const av = String(a[sortKey] ?? "").toLocaleLowerCase("es-CL");
      const bv = String(b[sortKey] ?? "").toLocaleLowerCase("es-CL");
      return av.localeCompare(bv, "es-CL") * dir;
    });

  // Actualizar indicadores de orden en el encabezado
  // Si el orden es el por defecto (id desc), no se muestra indicador en ninguna columna
  const isDefaultSort = sortKey === "id" && sortDir === "desc";

  document.querySelectorAll(".sort-btn").forEach(btn => {
    const indicator = btn.querySelector(".sort-indicator");
    if (!indicator) return;

    if (!isDefaultSort && btn.dataset.sort === sortKey) {
      indicator.textContent = sortDir === "asc" ? "▲" : "▼";
      indicator.classList.remove("opacity-60");
      indicator.classList.add("opacity-100");
    } else {
      indicator.textContent = "";
      indicator.classList.remove("opacity-100");
      indicator.classList.add("opacity-60");
    }
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  $("#products-count").textContent =
    `${total} ${total === 1 ? "producto" : "productos"}`;

  const pageInfo = $("#products-page-info");
  if (pageInfo) {
    pageInfo.textContent = total
      ? `Página ${currentPage} de ${totalPages}`
      : "Página 1";
  }

  const prevBtn = $("#products-prev");
  const nextBtn = $("#products-next");
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

  $("#products-table").innerHTML = pageItems.length
    ? pageItems.map((product, index) => {
        const low = Number(product.stock) <= 5;

        const quantity = Number(product.stock).toLocaleString(
          "es-CL",
          { maximumFractionDigits: 3 }
        );

        return `
          <tr class="transition odd:bg-white even:bg-slate-50 hover:bg-indigo-50">
            <td class="px-5 py-4">
              <p class="font-semibold text-slate-900">
                ${escapeHtml(product.name)}
              </p>
              <p class="mt-0.5 text-xs text-slate-500">
                ID #${start + index + 1}
              </p>
            </td>

            <td class="px-5 py-4 text-slate-700">
              ${escapeHtml(product.barcode || "—")}
            </td>

            <td class="px-5 py-4 text-slate-700">
              ${escapeHtml(product.category)}
            </td>

            <td class="px-5 py-4 font-semibold text-slate-900">
              ${money(product.sale_price)}
            </td>

            <td class="px-5 py-4 font-medium text-slate-800">
              ${quantity}
              <span class="text-xs text-slate-500">
                ${product.unit === "kg" ? "kg" : "un."}
              </span>
            </td>

            <td class="px-5 py-4">
              <span class="inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
                low
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800"
              }">
                ${low ? "Stock bajo" : "Disponible"}
              </span>
            </td>

            <td class="px-5 py-4">
              <div class="flex items-center gap-2">
                <button
                  data-action="edit"
                  data-id="${product.id}"
                  class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Editar
                </button>

                <button
                  data-action="delete"
                  data-id="${product.id}"
                  class="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  Eliminar
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join("")
    : `
      <tr>
        <td colspan="7" class="px-5 py-12 text-center">
          <p class="text-base font-semibold text-slate-700">No se encontraron productos</p>
          <p class="mt-1 text-sm text-slate-500">
            Prueba con otro término de búsqueda o agrega un nuevo producto.
          </p>
        </td>
      </tr>
    `;
}

async function refresh() {
  try {
    if (!window.inventoryAPI) {
      console.error("[refresh] window.inventoryAPI no está disponible.");
      return;
    }

    const [loadedProducts, stats] = await Promise.all([
      window.inventoryAPI.getProducts(),
      window.inventoryAPI.getDashboardStats()
    ]);

    console.log("[refresh] typeof loadedProducts:", typeof loadedProducts);
    console.log("[refresh] loadedProducts (JSON):", JSON.stringify(loadedProducts));
    console.log("[refresh] loadedProducts?.length:", loadedProducts?.length);
    console.log("[refresh] Stats:", stats);

    // Acepta array directo o { data: [...] } / { products: [...] }
    let list = loadedProducts;
    if (list && !Array.isArray(list)) {
      list = list.data || list.products || list.rows || [];
    }
    products = Array.isArray(list) ? list : [];

    if (!products.length) {
      console.warn(
        "[refresh] getProducts() no devolvió productos. Valor crudo:",
        loadedProducts
      );
      const table = $("#products-table");
      if (table) {
        table.innerHTML = `
          <tr>
            <td colspan="7" class="px-5 py-12 text-center">
              <p class="text-base font-semibold text-slate-700">Aún no tienes productos registrados</p>
              <p class="mt-1 text-sm text-slate-500">
                Usa el botón <span class="font-semibold text-indigo-600">"Agregar producto"</span> para crear tu primer producto,
                o <span class="font-semibold text-indigo-600">"Generar productos de prueba"</span> para llenar el inventario automáticamente.
              </p>
            </td>
          </tr>
        `;
      }
      return;
    }

    updateStatCard(
      '[data-stat="products"]',
      "#stat-products",
      Number(stats?.products ?? 0),
      v => Math.round(v).toLocaleString("es-CL"),
      "products"
    );
    updateStatCard(
      '[data-stat="low-stock"]',
      "#stat-low-stock",
      Number(stats?.lowStock ?? 0),
      v => Math.round(v).toLocaleString("es-CL"),
      "lowStock"
    );
    updateStatCard(
      '[data-stat="stock-value"]',
      "#stat-stock-value",
      Number(stats?.stockValue ?? 0),
      v => money(v),
      "stockValue"
    );
    // Ventas de hoy: combina lo que reporte el backend con las ventas
    // registradas localmente desde el POS (para reflejar el acumulado del día).
    const localTodaySales = getTodaySalesTotal();
    const backendTodaySales = Number(stats?.todaySales ?? 0);
    const todaySalesTotal = Math.max(backendTodaySales, localTodaySales);

    updateStatCard(
      '[data-stat="sales"]',
      "#stat-sales",
      todaySalesTotal,
      v => money(v),
      "todaySales"
    );

    // Render diferido con rAF para no bloquear el hilo principal
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => renderProducts());
    } else {
      renderProducts();
    }

    // Mantiene los productos disponibles para la vista de reportes
    window.__reportsProducts = products;
    // Si la vista de reportes está visible, la refresca
    const reportsView = document.getElementById("view-reportes");
    if (reportsView && !reportsView.classList.contains("hidden") &&
        typeof window.renderReports === "function") {
      window.renderReports();
    }
    // Notifica a reportes que los productos cambiaron (por si la vista no está visible aún)
    window.dispatchEvent(new CustomEvent("reports:refresh"));

    // Actualiza el contenido de los paneles de detalle de las stat-cards
    updateStatDetails(stats, todaySalesTotal);

  } catch (error) {
    console.error("[refresh] Error:", error);
    toast(friendlyError(error));
  }
}

function bind(selector, event, handler) {
  const element = $(selector);
  if (!element) {
    console.warn(`Elemento no encontrado: ${selector}`);
    return;
  }
  element.addEventListener(event, handler);
}

function init() {
  console.log("[init] DOM listo, enlazando listeners...");

  if (!window.inventoryAPI) {
    console.error(
      "[init] window.inventoryAPI no está definido. Revisa preload.js y contextBridge."
    );
  }

  // Agregar producto
  bind("#open-product-modal", "click", () => {
    console.log("[click] Abriendo modal de producto");
    openModal();
  });

  // Generar productos de prueba
  bind("#seed-products", "click", async event => {
    if (typeof window.seedProducts !== "function") {
      toast("El script de seed no está cargado.");
      return;
    }

    const button = event.currentTarget;
    if (button.disabled) return;

    button.disabled = true;
    button.classList.add("opacity-60", "cursor-not-allowed");
    const originalText = button.textContent;
    button.textContent = "Generando...";

    const countInput = $("#seed-count");
    let count = Math.floor(Number(countInput?.value));
    if (!Number.isFinite(count) || count < 1) count = 1;

    toast(`Generando ${count} productos de prueba...`);
    try {
      const result = await window.seedProducts(count);
      if (result?.busy) {
        toast("Ya hay una generación en curso, espera un momento.");
      } else {
        toast(`Listo: ${result.created} productos agregados.`);
      }
    } catch (error) {
      console.error("[seed] Error:", error);
      toast("No se pudieron generar los productos de prueba.");
    } finally {
      button.disabled = false;
      button.classList.remove("opacity-60", "cursor-not-allowed");
      button.textContent = originalText;
    }
  });

  // Borrar todos los movimientos
  bind("#delete-all-movements", "click", async event => {
    const button = event.currentTarget;
    if (button.disabled) return;

    const all = loadMovements();
    if (!all.length) {
      toast("No hay movimientos para borrar.");
      return;
    }

    const confirmed = await confirmDialog(
      `¿Estás seguro de eliminar TODOS los movimientos (${all.length})? Esta acción no se puede deshacer.`,
      { title: "Borrar todos los movimientos", acceptText: "Borrar todos" }
    );
    if (!confirmed) return;

    button.disabled = true;
    button.classList.add("opacity-60", "cursor-not-allowed");
    const originalText = button.textContent;
    button.textContent = "Borrando...";

    try {
      localStorage.removeItem(MOVEMENTS_KEY);
      movementsPage = 1;
      renderMovements();
      toast("Historial de movimientos eliminado.");
    } catch (error) {
      console.error("[movements] Error al borrar:", error);
      toast("No se pudieron borrar los movimientos.");
    } finally {
      button.disabled = false;
      button.classList.remove("opacity-60", "cursor-not-allowed");
      button.textContent = originalText;
    }
  });

  // Borrar todos los productos
  bind("#delete-all-products", "click", async event => {
    if (!products.length) {
      toast("No hay productos para borrar.");
      return;
    }

    const confirmed = await confirmDialog(
      `¿Estás seguro de eliminar TODOS los productos (${products.length})? Esta acción no se puede deshacer.`,
      { title: "Borrar todos los productos", acceptText: "Borrar todos" }
    );
    if (!confirmed) return;

    const button = event.currentTarget;
    if (button.disabled) return;

    button.disabled = true;
    button.classList.add("opacity-60", "cursor-not-allowed");
    const originalText = button.textContent;
    button.textContent = "Borrando...";

    try {
      const ids = products.map(p => p.id);
      let deleted = 0;
      let failed = 0;

      const BATCH_SIZE = 5;
      for (let i = 0; i < ids.length; i += BATCH_SIZE) {
        const batch = ids.slice(i, i + BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.map(id => window.inventoryAPI.deleteProduct(id))
        );
        results.forEach(r => {
          if (r.status === "fulfilled") deleted++;
          else failed++;
        });
        await new Promise(resolve => setTimeout(resolve, 0));
      }

      await refresh();
      toast(
        failed > 0
          ? `Se borraron ${deleted} productos (${failed} fallaron).`
          : `Se borraron ${deleted} productos.`
      );
    } catch (error) {
      console.error("[delete-all] Error:", error);
      toast(friendlyError(error));
    } finally {
      button.disabled = false;
      button.classList.remove("opacity-60", "cursor-not-allowed");
      button.textContent = originalText;
    }
  });

  // Cerrar ventanas
  bind("#close-product-modal", "click", closeModal);
  bind("#cancel-product", "click", closeModal);

  // Buscar productos (con debounce para no congelar la UI con muchos productos)
  let searchTimer = null;
  const searchClearBtn = $("#search-clear");

  function updateSearchClearVisibility() {
    const input = $("#search-products");
    if (!input || !searchClearBtn) return;
    searchClearBtn.classList.toggle("hidden", input.value.length === 0);
  }

  bind("#search-products", "input", event => {
    const input = event.currentTarget;
    const raw = input.value;
    const capitalized = capitalizeWords(raw);

    if (capitalized !== raw) {
      const pos = input.selectionStart;
      input.value = capitalized;
      try {
        input.setSelectionRange(pos, pos);
      } catch (_) { /* noop */ }
    }

    updateSearchClearVisibility();

    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentPage = 1;
      renderProducts();
    }, 200);
  });

  if (searchClearBtn) {
    searchClearBtn.addEventListener("click", () => {
      const input = $("#search-products");
      if (!input) return;
      input.value = "";
      updateSearchClearVisibility();
      input.focus();
      currentPage = 1;
      renderProducts();
    });
  }

  // Ordenar por columna al hacer clic en el encabezado
  // Ciclo: asc -> desc -> volver al orden por defecto (id desc)
  document.querySelectorAll(".sort-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.sort;

      if (sortKey === key) {
        if (sortDir === "asc") {
          sortDir = "desc";
        } else {
          // Tercer clic: volver al orden por defecto
          sortKey = "id";
          sortDir = "desc";
        }
      } else {
        sortKey = key;
        sortDir = "asc";
      }

      renderProducts();
    });
  });

  // Paginación
  bind("#products-prev", "click", () => {
    if (currentPage > 1) {
      currentPage--;
      renderProducts();
    }
  });

  bind("#products-next", "click", () => {
    currentPage++;
    renderProducts();
  });

  // Actualizar margen en vivo
  bind("#product-cost", "input", updateMargin);
  bind("#product-sale", "input", updateMargin);

  // Selector visual de tipo de venta
  document.querySelectorAll(".unit-option").forEach(btn => {
    btn.addEventListener("click", () => setUnit(btn.dataset.unit));
  });

  // Enter avanza al siguiente campo (no envía el form)
  bind("#product-form", "keydown", event => {
    if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
      const target = event.target;
      if (target.tagName === "INPUT" || target.tagName === "SELECT") {
        event.preventDefault();
        const focusables = Array.from(
          event.currentTarget.querySelectorAll(
            "input:not([type=hidden]), select, textarea, button[type=submit]"
          )
        ).filter(el => !el.disabled && el.offsetParent !== null);
        const idx = focusables.indexOf(target);
        if (idx >= 0 && idx < focusables.length - 1) {
          focusables[idx + 1].focus();
        }
      }
    }
  });

  // Ctrl+Enter guarda desde cualquier campo
  bind("#product-form", "keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  });

  // Esc cierra el modal de producto y los modales de clientes
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      const modal = $("#product-modal");
      if (modal && !modal.classList.contains("hidden")) {
        closeModal();
      }
      const clientModal = $("#client-modal");
      if (clientModal && !clientModal.classList.contains("hidden")) {
        closeClientModal();
      }
      const clientMovementModal = $("#client-movement-modal");
      if (clientMovementModal && !clientMovementModal.classList.contains("hidden")) {
        closeClientMovementModal();
      }
      const clientHistoryModal = $("#client-history-modal");
      if (clientHistoryModal && !clientHistoryModal.classList.contains("hidden")) {
        closeClientHistoryModal();
      }
      const posCreditModal = $("#pos-credit-modal");
      if (posCreditModal && !posCreditModal.classList.contains("hidden")) {
        posCreditModal.classList.add("hidden");
        posCreditModal.classList.remove("flex");
        document.body.style.overflow = "";
      }
      const cashMovementModal = $("#cash-movement-modal");
      if (cashMovementModal && !cashMovementModal.classList.contains("hidden")) {
        closeCashMovementModal();
      }
      const cashOpenModal = $("#cash-open-modal");
      if (cashOpenModal && !cashOpenModal.classList.contains("hidden")) {
        closeCashOpenModal();
      }
      const cashCloseModal = $("#cash-close-modal");
      if (cashCloseModal && !cashCloseModal.classList.contains("hidden")) {
        closeCashCloseModal();
      }
    }
  });

  // Categorías: mostrar/ocultar input de nueva categoría
  function showCategoryError(message) {
    const error = $("#new-category-error");
    const input = $("#new-category-input");
    if (!error) return;

    if (message) {
      error.textContent = message;
      error.classList.remove("hidden");
      if (input) {
        input.classList.add("border-red-500", "focus:border-red-600", "focus:ring-red-200");
        input.classList.remove("border-slate-300", "focus:border-indigo-600", "focus:ring-indigo-200");
      }
    } else {
      error.textContent = "";
      error.classList.add("hidden");
      if (input) {
        input.classList.remove("border-red-500", "focus:border-red-600", "focus:ring-red-200");
        input.classList.add("border-slate-300", "focus:border-indigo-600", "focus:ring-indigo-200");
      }
    }
  }

  bind("#toggle-new-category", "click", () => {
    const wrapper = $("#new-category-wrapper");
    const input = $("#new-category-input");
    if (!wrapper || !input) return;

    wrapper.classList.toggle("hidden");
    wrapper.classList.toggle("flex");

    if (!wrapper.classList.contains("hidden")) {
      input.value = "";
      showCategoryError("");
      input.focus();
    }
  });

  bind("#cancel-new-category", "click", () => {
    const wrapper = $("#new-category-wrapper");
    if (!wrapper) return;
    wrapper.classList.add("hidden");
    wrapper.classList.remove("flex");
    showCategoryError("");
  });

  bind("#new-category-input", "input", () => {
    const input = $("#new-category-input");
    if (!input) return;

    const value = input.value.trim();

    if (!value) {
      showCategoryError("");
      return;
    }

    const categories = loadCategories();
    const name = capitalizeWords(value);

    if (categories.some(cat => cat.toLowerCase() === name.toLowerCase())) {
      showCategoryError("Esa categoría ya existe.");
    } else {
      showCategoryError("");
    }
  });

  bind("#save-new-category", "click", () => {
    const input = $("#new-category-input");
    const select = $("#product-category");
    const wrapper = $("#new-category-wrapper");

    if (!input || !select || !wrapper) return;

    const name = capitalizeWords(input.value.trim());

    if (!name) {
      toast("Escribe un nombre para la categoría.");
      input.focus();
      return;
    }

    const categories = loadCategories();

    if (categories.some(cat => cat.toLowerCase() === name.toLowerCase())) {
      toast("Esa categoría ya existe.");
      input.focus();
      return;
    }

    categories.push(name);
    saveCategories(categories);
    renderCategoryOptions(name);

    wrapper.classList.add("hidden");
    wrapper.classList.remove("flex");
    input.value = "";
    showCategoryError("");

    toast(`Categoría "${name}" creada.`);
  });

  // Editar y eliminar productos
  bind("#products-table", "click", async event => {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = Number(button.dataset.id);
    const product = products.find(item => item.id === id);

    if (!product) return;

    if (button.dataset.action === "edit") {
      openModal(product);
      return;
    }

    if (button.dataset.action === "delete") {
      const confirmed = await confirmDialog(
        `¿Estás seguro de eliminar "${product.name}"? Esta acción no se puede deshacer.`,
        { title: "Eliminar producto", acceptText: "Eliminar" }
      );

      if (!confirmed) return;

      try {
        await window.inventoryAPI.deleteProduct(id);

        // Registra salida por eliminación
        if (Number(product.stock) > 0) {
          recordMovement({
            productName: product.name,
            type: "salida",
            quantity: Number(product.stock),
            unit: product.unit,
            reason: "Producto eliminado"
          });
        }

        await refresh();
        toast("Producto eliminado correctamente.");
      } catch (error) {
        console.error(error);
        toast(friendlyError(error));
      }
    }
  });

  // Guardar o actualizar producto
  bind("#product-form", "submit", async event => {
    event.preventDefault();

    if (!validateProductForm(event.currentTarget)) return;

    const form = new FormData(event.currentTarget);
    const product = Object.fromEntries(form.entries());

    product.name = capitalizeWords(product.name);
    product.category = capitalizeWords(product.category);

    for (const field of [
      "cost_price", "sale_price", "stock", "min_stock"
    ]) {
      product[field] = Math.trunc(Number(product[field]) || 0);
    }

    try {
      if (editingProductId) {
        const previous = products.find(p => p.id === editingProductId);
        await window.inventoryAPI.updateProduct(
          editingProductId,
          product
        );

        // Registra movimiento si cambió el stock
        if (previous) {
          const diff = Number(product.stock) - Number(previous.stock);
          if (diff !== 0) {
            recordMovement({
              productName: product.name,
              type: diff > 0 ? "entrada" : "salida",
              quantity: Math.abs(diff),
              unit: product.unit,
              reason: "Editar producto"
            });
          }
        }

        toast("Producto actualizado correctamente.");
      } else {
        await window.inventoryAPI.createProduct(product);

        // Registra entrada inicial del producto
        if (Number(product.stock) > 0) {
          recordMovement({
            productName: product.name,
            type: "entrada",
            quantity: Number(product.stock),
            unit: product.unit,
            reason: "Registro de producto"
          });
        }

        toast("Producto registrado correctamente.");
      }

      closeModal();
      await refresh();

    } catch (error) {
      console.error(error);
      toast(friendlyError(error));
    }
  });

  // ============================================================
  // Sidebar: colapsar/expandir, drawer móvil y sección activa
  // ============================================================
  const SIDEBAR_KEY = "inventory.sidebar.collapsed";

  const sidebar = $("#sidebar");
  const sidebarToggle = $("#sidebar-toggle");
  const sidebarOpen = $("#sidebar-open");
  const sidebarOverlay = $("#sidebar-overlay");

  function applySidebarCollapsed(collapsed) {
    if (!sidebar) return;
    sidebar.classList.toggle("is-collapsed", collapsed);
    if (sidebarToggle) {
      sidebarToggle.setAttribute(
        "aria-label",
        collapsed ? "Expandir menú" : "Colapsar menú"
      );
      sidebarToggle.setAttribute(
        "title",
        collapsed ? "Expandir menú" : "Colapsar menú"
      );
    }
  }

  function loadSidebarCollapsed() {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function saveSidebarCollapsed(collapsed) {
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
    } catch (_) { /* noop */ }
  }

  applySidebarCollapsed(loadSidebarCollapsed());

  if (sidebarToggle) {
    sidebarToggle.addEventListener("click", () => {
      const collapsed = !sidebar.classList.contains("is-collapsed");
      applySidebarCollapsed(collapsed);
      saveSidebarCollapsed(collapsed);
    });
  }

  function openSidebarMobile() {
    if (!sidebar || !sidebarOverlay) return;
    sidebar.classList.add("is-open");
    sidebarOverlay.classList.remove("hidden");
    sidebarOverlay.classList.add("is-visible");
  }

  function closeSidebarMobile() {
    if (!sidebar || !sidebarOverlay) return;
    sidebar.classList.remove("is-open");
    sidebarOverlay.classList.add("hidden");
    sidebarOverlay.classList.remove("is-visible");
  }

  if (sidebarOpen) {
    sidebarOpen.addEventListener("click", openSidebarMobile);
  }
  if (sidebarOverlay) {
    sidebarOverlay.addEventListener("click", closeSidebarMobile);
  }

  // ============================================================
  // Navegación entre vistas (router simple)
  // ============================================================
  const navItems = Array.from(document.querySelectorAll(".nav-item[data-section]"));

  // Mapa de secciones -> vista + título + breadcrumb
  const VIEWS = {
    resumen: {
      viewId: "view-resumen",
      title: "Panel principal",
      breadcrumb: "Resumen"
    },
    inventario: {
      viewId: "view-inventario",
      title: "Inventario",
      breadcrumb: "Inventario"
    },
    pos: {
      viewId: "view-pos",
      title: "Punto de venta",
      breadcrumb: "Punto de venta"
    },
    movimientos: {
      viewId: "view-movimientos",
      title: "Registro de movimientos",
      breadcrumb: "Registro de movimientos"
    },
    clientes: {
      viewId: "view-clientes",
      title: "Clientes y fiados",
      breadcrumb: "Clientes y fiados"
    },
    caja: {
      viewId: "view-caja",
      title: "Caja",
      breadcrumb: "Caja"
    },
    reportes: {
      viewId: "view-reportes",
      title: "Reportes",
      breadcrumb: "Reportes"
    }
  };

  function setActiveSection(sectionId) {
    navItems.forEach(item => {
      item.classList.toggle("active", item.dataset.section === sectionId);
    });
  }

  function showView(sectionId) {
    const config = VIEWS[sectionId] || VIEWS.resumen;

    // Oculta todas las vistas
    document.querySelectorAll("#view-resumen, #view-inventario, #view-pos, #view-movimientos, #view-clientes, #view-caja, #view-reportes").forEach(view => {
      view.classList.add("hidden");
    });

    // Muestra la vista correspondiente
    const target = document.getElementById(config.viewId);
    if (target) target.classList.remove("hidden");

    // Actualiza header
    const titleEl = $("#page-title");
    const breadcrumbEl = $("#breadcrumb-section");
    if (titleEl) titleEl.textContent = config.title;
    if (breadcrumbEl) breadcrumbEl.textContent = config.breadcrumb;

    // Actualiza ítem activo del sidebar
    setActiveSection(sectionId);

    // Si es la vista de movimientos, renderiza la tabla
    if (sectionId === "movimientos") {
      renderMovements();
    }

    // Si es la vista de clientes, renderiza la tabla
    if (sectionId === "clientes") {
      renderClients();
    }

    // Si es la vista de caja, renderiza el panel
    if (sectionId === "caja") {
      renderCash();
    }

    // Si es la vista de reportes, renderiza los gráficos
    if (sectionId === "reportes") {
      // Asegura que los productos estén cargados para los reportes
      window.__reportsProducts = products;
      if (typeof window.renderReports === "function") {
        // Pequeño delay para que el DOM de la vista esté visible antes de renderizar
        requestAnimationFrame(() => {
          window.renderReports();
        });
      }
    }

    // Actualiza hash de la URL (sin recargar)
    if (window.location.hash !== `#${sectionId}`) {
      history.replaceState(null, "", `#${sectionId}`);
    }
  }

  navItems.forEach(item => {
    item.addEventListener("click", event => {
      event.preventDefault();
      const sectionId = item.dataset.section;
      showView(sectionId);

      // En móvil, cerrar el drawer al navegar
      if (window.matchMedia("(max-width: 47.99rem)").matches) {
        closeSidebarMobile();
      }
    });
  });

  // Aplica la vista inicial según el hash de la URL
  const initialSection = (window.location.hash || "#resumen").replace("#", "");
  showView(VIEWS[initialSection] ? initialSection : "resumen");

  // ============================================================
  // Punto de venta (POS): búsqueda, carrito y cobro
  // ============================================================
  const posSearch = $("#pos-search");
  const posResults = $("#pos-results");
  const posCart = $("#pos-cart");
  const posTotal = $("#pos-total");
  const posCheckout = $("#pos-checkout");

  // Carrito: Map<productId, { product, qty }>
  const posCartItems = new Map();

  // Método de pago seleccionado
  let posPaymentMethod = "efectivo";

  const PAYMENT_LABELS = {
    efectivo: "Efectivo",
    debito: "Débito",
    transferencia: "Transferencia"
  };

  function posGetTotal() {
    return Array.from(posCartItems.values())
      .reduce((sum, { product, qty }) => sum + Number(product.sale_price) * qty, 0);
  }

  function posSetPaymentMethod(method) {
    if (!PAYMENT_LABELS[method]) return;
    posPaymentMethod = method;

    document.querySelectorAll(".pay-method").forEach(btn => {
      const active = btn.dataset.payMethod === method;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });
  }

  document.querySelectorAll(".pay-method").forEach(btn => {
    btn.addEventListener("click", () => posSetPaymentMethod(btn.dataset.payMethod));
  });

  // Inicializa el método por defecto
  posSetPaymentMethod("efectivo");

  function posRenderResults(query) {
    if (!posResults) return;

    const q = (query || "").trim().toLocaleLowerCase("es-CL");

    if (!q) {
      posResults.innerHTML = `
        <p class="px-2 py-8 text-center text-sm text-slate-500">
          Escribe o escanea un producto para comenzar la venta.
        </p>
      `;
      return;
    }

    const matches = products
      .filter(p => {
        const haystack = `${p.name || ""} ${p.barcode || ""} ${p.category || ""}`
          .toLocaleLowerCase("es-CL");
        return haystack.includes(q);
      })
      .slice(0, 30);

    if (!matches.length) {
      posResults.innerHTML = `
        <p class="px-2 py-8 text-center text-sm text-slate-500">
          No se encontraron productos para "<span class="font-semibold">${escapeHtml(query)}</span>".
        </p>
      `;
      return;
    }

    posResults.innerHTML = matches.map(p => {
      const stock = Number(p.stock) || 0;
      const outOfStock = stock <= 0;
      const unit = p.unit === "kg" ? "kg" : "un.";

      return `
        <button
          type="button"
          data-pos-add="${p.id}"
          ${outOfStock ? "disabled" : ""}
          class="mb-2 flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-indigo-400 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50">
          <div class="min-w-0">
            <p class="truncate font-semibold text-slate-900">${escapeHtml(p.name)}</p>
            <p class="mt-0.5 text-xs text-slate-500">
              ${escapeHtml(p.barcode || "Sin código")} · ${escapeHtml(p.category || "")}
            </p>
          </div>
          <div class="shrink-0 text-right">
            <p class="font-semibold text-slate-900">${money(p.sale_price)}</p>
            <p class="mt-0.5 text-xs ${outOfStock ? "text-red-600" : "text-slate-500"}">
              ${outOfStock ? "Sin stock" : `Stock: ${stock.toLocaleString("es-CL", { maximumFractionDigits: 3 })} ${unit}`}
            </p>
          </div>
        </button>
      `;
    }).join("");
  }

  function posRenderCart() {
    if (!posCart) return;

    // Modo compacto cuando hay varios ítems para reducir el scroll
    posCart.classList.toggle("is-compact", posCartItems.size > 2);

    if (posCartItems.size === 0) {
      posCart.innerHTML = `
        <p class="px-2 py-8 text-center text-sm text-slate-500">
          El carrito está vacío.
        </p>
      `;
    } else {
      posCart.innerHTML = Array.from(posCartItems.values()).map(({ product, qty }) => {
        const unit = product.unit === "kg" ? "kg" : "un.";
        const subtotal = Number(product.sale_price) * qty;

        return `
          <div class="mb-2 rounded-xl border border-slate-200 bg-white p-3">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold text-slate-900">${escapeHtml(product.name)}</p>
                <p class="mt-0.5 text-xs text-slate-500">${money(product.sale_price)} / ${unit}</p>
              </div>
              <button
                type="button"
                data-pos-remove="${product.id}"
                class="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                aria-label="Quitar del carrito"
                title="Quitar del carrito">×</button>
            </div>
            <div class="mt-2 flex items-center justify-between gap-2">
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  data-pos-dec="${product.id}"
                  class="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-700 transition hover:bg-slate-100"
                  aria-label="Disminuir cantidad">−</button>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value="${Math.round(qty)}"
                  data-pos-qty="${product.id}"
                  class="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
                <button
                  type="button"
                  data-pos-inc="${product.id}"
                  class="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-700 transition hover:bg-slate-100"
                  aria-label="Aumentar cantidad">+</button>
              </div>
              <p class="text-sm font-semibold text-slate-900">${money(subtotal)}</p>
            </div>
          </div>
        `;
      }).join("");
    }

    const total = posGetTotal();

    if (posTotal) posTotal.textContent = money(total);
    if (posCheckout) posCheckout.disabled = posCartItems.size === 0;
    const posCreditBtn = $("#pos-credit");
    if (posCreditBtn) posCreditBtn.disabled = posCartItems.size === 0;
  }

  function posAddToCart(productId) {
    const product = products.find(p => Number(p.id) === Number(productId));
    if (!product) return;

    const stock = Number(product.stock) || 0;
    if (stock <= 0) {
      toast("Este producto no tiene stock disponible.");
      return;
    }

    const existing = posCartItems.get(product.id);
    const step = 1;

    if (existing) {
      const nextQty = Math.min(Math.round(existing.qty) + step, Math.floor(stock));
      existing.qty = nextQty;
    } else {
      posCartItems.set(product.id, { product, qty: Math.min(step, Math.floor(stock)) });
    }

    posRenderCart();
  }

  function posSetQty(productId, qty) {
    const item = posCartItems.get(productId);
    if (!item) return;

    const stock = Math.floor(Number(item.product.stock) || 0);
    const parsed = Math.round(Number(qty));

    if (!Number.isFinite(parsed) || parsed <= 0) {
      posCartItems.delete(productId);
    } else {
      item.qty = Math.min(parsed, stock);
    }

    posRenderCart();
  }

  function posRemoveFromCart(productId) {
    posCartItems.delete(productId);
    posRenderCart();
  }

  // Búsqueda en POS (con debounce y capitalización como el buscador del inventario)
  let posSearchTimer = null;
  if (posSearch) {
    posSearch.addEventListener("input", event => {
      const input = event.currentTarget;
      const raw = input.value;
      const capitalized = capitalizeWords(raw);

      if (capitalized !== raw) {
        const pos = input.selectionStart;
        input.value = capitalized;
        try {
          input.setSelectionRange(pos, pos);
        } catch (_) { /* noop */ }
      }

      clearTimeout(posSearchTimer);
      posSearchTimer = setTimeout(() => posRenderResults(input.value), 150);
    });
  }

  // Click en resultados -> agregar al carrito
  if (posResults) {
    posResults.addEventListener("click", event => {
      const btn = event.target.closest("button[data-pos-add]");
      if (!btn || btn.disabled) return;
      posAddToCart(Number(btn.dataset.posAdd));
    });
  }

  // Controles del carrito (delegación de eventos)
  if (posCart) {
    posCart.addEventListener("click", event => {
      const inc = event.target.closest("button[data-pos-inc]");
      if (inc) {
        const id = Number(inc.dataset.posInc);
        const item = posCartItems.get(id);
        if (item) {
          posSetQty(id, Math.round(item.qty) + 1);
        }
        return;
      }

      const dec = event.target.closest("button[data-pos-dec]");
      if (dec) {
        const id = Number(dec.dataset.posDec);
        const item = posCartItems.get(id);
        if (item) {
          posSetQty(id, Math.round(item.qty) - 1);
        }
        return;
      }

      const remove = event.target.closest("button[data-pos-remove]");
      if (remove) {
        posRemoveFromCart(Number(remove.dataset.posRemove));
      }
    });

    posCart.addEventListener("change", event => {
      const input = event.target.closest("input[data-pos-qty]");
      if (!input) return;
      posSetQty(Number(input.dataset.posQty), input.value);
    });
  }

  // Cobrar: descuenta stock y refresca
  if (posCheckout) {
    posCheckout.addEventListener("click", async () => {
      if (posCartItems.size === 0) return;

      const items = Array.from(posCartItems.values());
      const total = posGetTotal();
      const methodLabel = PAYMENT_LABELS[posPaymentMethod] || "Efectivo";

      const confirmMessage = `¿Confirmar venta por ${money(total)} con pago en ${methodLabel}? Se descontará el stock de ${items.length} producto(s).`;

      const confirmed = await confirmDialog(
        confirmMessage,
        { title: "Confirmar venta", acceptText: "Cobrar" }
      );
      if (!confirmed) return;

      posCheckout.disabled = true;
      const originalText = posCheckout.textContent;
      posCheckout.textContent = "Procesando...";

      try {
        for (const { product, qty } of items) {
          const newStock = Math.max(0, Number(product.stock) - qty);
          await window.inventoryAPI.updateProduct(product.id, {
            ...product,
            stock: newStock
          });

          // Registra la salida por venta
          recordMovement({
            productName: product.name,
            type: "salida",
            quantity: qty,
            unit: product.unit,
            reason: `Venta (${methodLabel})`
          });
        }

        // Registra la venta localmente para reflejarla en "Ventas de hoy"
        recordSale({
          total,
          method: posPaymentMethod,
          items
        });

        posCartItems.clear();
        posRenderCart();
        if (posSearch) posSearch.value = "";
        posRenderResults("");

        await refresh();

        toast(`Venta registrada por ${money(total)} en ${methodLabel}.`);
      } catch (error) {
        console.error("[pos] Error al cobrar:", error);
        toast(friendlyError(error));
      } finally {
        posCheckout.textContent = originalText;
        posCheckout.disabled = posCartItems.size === 0;
      }
    });
  }

  // Fiar: registra la venta como deuda del cliente seleccionado
  const posCredit = $("#pos-credit");
  const posCreditModal = $("#pos-credit-modal");
  const posCreditForm = $("#pos-credit-form");
  const posCreditClientSelect = $("#pos-credit-client");
  const posCreditSubtitle = $("#pos-credit-subtitle");

  function openPosCreditModal() {
    if (!posCreditModal || !posCreditClientSelect) return;

    const clients = loadClients();
    if (!clients.length) {
      toast("Primero debes registrar al menos un cliente.");
      return;
    }

    // Llena el select con los clientes y su saldo actual
    posCreditClientSelect.innerHTML = `
      <option value="">Selecciona un cliente</option>
      ${clients.map(c => `
        <option value="${c.id}">
          ${escapeHtml(c.name)}${c.phone ? ` (${escapeHtml(c.phone)})` : ""} — Saldo: ${money(getClientBalance(c.id))}
        </option>
      `).join("")}
    `;

    const total = posGetTotal();
    if (posCreditSubtitle) {
      posCreditSubtitle.textContent = `Total a fiar: ${money(total)} · ${posCartItems.size} producto(s)`;
    }

    posCreditModal.classList.remove("hidden");
    posCreditModal.classList.add("flex");
    document.body.style.overflow = "hidden";

    posCreditClientSelect.focus();
  }

  function closePosCreditModal() {
    if (!posCreditModal) return;
    posCreditModal.classList.add("hidden");
    posCreditModal.classList.remove("flex");
    document.body.style.overflow = "";
  }

  if (posCredit) {
    posCredit.addEventListener("click", () => {
      if (posCartItems.size === 0) return;
      openPosCreditModal();
    });
  }

  bind("#close-pos-credit-modal", "click", closePosCreditModal);
  bind("#cancel-pos-credit", "click", closePosCreditModal);

  if (posCreditForm) {
    posCreditForm.addEventListener("submit", async event => {
      event.preventDefault();

      const clientId = Number(posCreditClientSelect?.value);
      const client = loadClients().find(c => Number(c.id) === clientId);
      if (!client) {
        toast("Selecciona un cliente válido.");
        posCreditClientSelect?.focus();
        return;
      }

      const items = Array.from(posCartItems.values());
      const total = posGetTotal();

      closePosCreditModal();

      const confirmed = await confirmDialog(
        `¿Fiar ${money(total)} a ${client.name}? Se descontará el stock de ${items.length} producto(s) y se sumará al saldo del cliente.`,
        { title: "Confirmar fiado", acceptText: "Fiar" }
      );
      if (!confirmed) return;

      if (posCredit) {
        posCredit.disabled = true;
        const originalText = posCredit.textContent;
        posCredit.textContent = "Procesando...";

        try {
          for (const { product, qty } of items) {
            const newStock = Math.max(0, Number(product.stock) - qty);
            await window.inventoryAPI.updateProduct(product.id, {
              ...product,
              stock: newStock
            });

            recordMovement({
              productName: product.name,
              type: "salida",
              quantity: qty,
              unit: product.unit,
              reason: `Fiado a ${client.name}`
            });
          }

          recordClientMovement({
            clientId: client.id,
            type: "fiado",
            amount: total,
            note: `Venta fiada (${items.length} producto${items.length === 1 ? "" : "s"})`
          });

          posCartItems.clear();
          posRenderCart();
          if (posSearch) posSearch.value = "";
          posRenderResults("");

          await refresh();
          renderClients();

          toast(`Fiado registrado a ${client.name} por ${money(total)}.`);
        } catch (error) {
          console.error("[pos] Error al fiar:", error);
          toast(friendlyError(error));
        } finally {
          posCredit.textContent = originalText;
          posCredit.disabled = posCartItems.size === 0;
        }
      }
    });
  }

  // Render inicial del carrito (vacío)
  posRenderCart();

  // ============================================================
  // Registro de movimientos: filtros y paginación
  // ============================================================
  bind("#mov-filter-type", "change", () => {
    movementsPage = 1;
    renderMovements();
  });

  let movSearchTimer = null;
  bind("#mov-search", "input", event => {
    const input = event.currentTarget;
    const raw = input.value;
    const capitalized = capitalizeWords(raw);

    if (capitalized !== raw) {
      const pos = input.selectionStart;
      input.value = capitalized;
      try {
        input.setSelectionRange(pos, pos);
      } catch (_) { /* noop */ }
    }

    clearTimeout(movSearchTimer);
    movSearchTimer = setTimeout(() => {
      movementsPage = 1;
      renderMovements();
    }, 200);
  });

  bind("#movimientos-prev", "click", () => {
    if (movementsPage > 1) {
      movementsPage--;
      renderMovements();
    }
  });

  bind("#movimientos-next", "click", () => {
    movementsPage++;
    renderMovements();
  });

  // ============================================================
  // Clientes y fiados: listeners
  // ============================================================
  bind("#open-client-modal", "click", () => openClientModal());
  bind("#close-client-modal", "click", closeClientModal);
  bind("#cancel-client", "click", closeClientModal);

  bind("#client-form", "submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.name.value.trim();
    const phone = form.elements.phone.value.trim();
    const notes = form.elements.notes.value.trim();

    if (!name) {
      toast("Debes ingresar el nombre del cliente.");
      form.elements.name.focus();
      return;
    }

    const clients = loadClients();

    if (editingClientId) {
      const idx = clients.findIndex(c => Number(c.id) === Number(editingClientId));
      if (idx >= 0) {
        clients[idx] = { ...clients[idx], name: capitalizeWords(name), phone, notes };
      }
      saveClients(clients);
      toast("Cliente actualizado.");
    } else {
      clients.push({
        id: Date.now(),
        name: capitalizeWords(name),
        phone,
        notes,
        createdAt: new Date().toISOString()
      });
      saveClients(clients);
      toast("Cliente registrado.");
    }

    closeClientModal();
    renderClients();
  });

  // Búsqueda de clientes
  let clientSearchTimer = null;
  bind("#client-search", "input", event => {
    const input = event.currentTarget;
    const raw = input.value;
    const capitalized = capitalizeWords(raw);
    if (capitalized !== raw) {
      const pos = input.selectionStart;
      input.value = capitalized;
      try { input.setSelectionRange(pos, pos); } catch (_) { /* noop */ }
    }
    clearTimeout(clientSearchTimer);
    clientSearchTimer = setTimeout(() => {
      clientsPage = 1;
      renderClients();
    }, 200);
  });

  // Paginación de clientes
  bind("#clients-prev", "click", () => {
    if (clientsPage > 1) {
      clientsPage--;
      renderClients();
    }
  });
  bind("#clients-next", "click", () => {
    clientsPage++;
    renderClients();
  });

  // Acciones de la tabla de clientes
  bind("#clients-table", "click", async event => {
    const button = event.target.closest("button[data-client-action]");
    if (!button) return;

    const id = Number(button.dataset.id);
    const action = button.dataset.clientAction;
    const client = loadClients().find(c => Number(c.id) === id);
    if (!client) return;

    if (action === "edit") {
      openClientModal(client);
      return;
    }

    if (action === "fiado" || action === "pago") {
      openClientMovementModal(id, action);
      return;
    }

    if (action === "history") {
      openClientHistoryModal(id);
      return;
    }

    if (action === "delete") {
      const balance = getClientBalance(id);
      const extra = balance > 0
        ? ` Este cliente tiene un saldo pendiente de ${money(balance)}.`
        : "";
      const confirmed = await confirmDialog(
        `¿Eliminar a "${client.name}"?${extra} Esta acción no se puede deshacer.`,
        { title: "Eliminar cliente", acceptText: "Eliminar" }
      );
      if (!confirmed) return;

      const clients = loadClients().filter(c => Number(c.id) !== id);
      saveClients(clients);

      // Elimina también los movimientos del cliente
      const movements = loadClientMovements().filter(m => Number(m.clientId) !== id);
      saveClientMovements(movements);

      renderClients();
      toast("Cliente eliminado.");
    }
  });

  // Modal de movimiento (fiado/pago)
  bind("#close-client-movement-modal", "click", closeClientMovementModal);
  bind("#cancel-client-movement", "click", closeClientMovementModal);

  bind("#client-movement-form", "submit", event => {
    event.preventDefault();
    const clientId = Number($("#client-movement-client-id").value);
    const type = $("#client-movement-type").value;
    const amountInput = $("#client-movement-amount");
    const noteInput = $("#client-movement-note");
    const amount = Number(amountInput?.value);
    const note = (noteInput?.value || "").trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      toast("El monto debe ser mayor a 0.");
      amountInput?.focus();
      return;
    }

    if (type === "pago") {
      const balance = getClientBalance(clientId);
      if (amount > balance) {
        toast(`El pago (${money(amount)}) supera el saldo pendiente (${money(balance)}).`);
        return;
      }
    }

    recordClientMovement({ clientId, type, amount, note });
    closeClientMovementModal();
    renderClients();
    toast(type === "pago" ? "Pago registrado." : "Fiado registrado.");
  });

  // Modal de historial
  bind("#close-client-history-modal", "click", closeClientHistoryModal);

  // ============================================================
  // Caja: apertura, cierre y movimientos manuales
  // ============================================================
  // Abrir caja (modal)
  const cashOpenModal = $("#cash-open-modal");
  const cashOpenForm = $("#cash-open-form");

  function openCashOpenModal() {
    if (!cashOpenModal || !cashOpenForm) return;
    cashOpenForm.reset();
    const amountInput = $("#cash-open-amount");
    if (amountInput) amountInput.value = "0";
    cashOpenModal.classList.remove("hidden");
    cashOpenModal.classList.add("flex");
    document.body.style.overflow = "hidden";
    amountInput?.focus();
    amountInput?.select();
  }

  function closeCashOpenModal() {
    if (!cashOpenModal) return;
    cashOpenModal.classList.add("hidden");
    cashOpenModal.classList.remove("flex");
    document.body.style.overflow = "";
  }

  bind("#cash-open-btn", "click", () => {
    const cash = loadCash();
    const today = todayISO();
    if (cash.current && cash.current.date === today) {
      toast("La caja ya está abierta hoy.");
      return;
    }
    openCashOpenModal();
  });

  bind("#close-cash-open-modal", "click", closeCashOpenModal);
  bind("#cancel-cash-open", "click", closeCashOpenModal);

  if (cashOpenForm) {
    cashOpenForm.addEventListener("submit", event => {
      event.preventDefault();
      const initialAmount = Number($("#cash-open-amount")?.value);
      if (!Number.isFinite(initialAmount) || initialAmount < 0) {
        toast("El monto inicial debe ser un número mayor o igual a 0.");
        $("#cash-open-amount")?.focus();
        return;
      }

      const cash = loadCash();
      cash.current = {
        date: todayISO(),
        initialAmount,
        openedAt: new Date().toISOString(),
        movements: []
      };
      saveCash(cash);
      closeCashOpenModal();
      renderCash();
      toast(`Caja abierta con ${money(initialAmount)}.`);
    });
  }

  // Cerrar caja (modal)
  const cashCloseModal = $("#cash-close-modal");
  const cashCloseForm = $("#cash-close-form");

  function openCashCloseModal() {
    if (!cashCloseModal || !cashCloseForm) return;
    const summary = getCashSummary();
    if (!summary.isOpen) {
      toast("No hay caja abierta hoy.");
      return;
    }
    cashCloseForm.reset();
    const subtitle = $("#cash-close-subtitle");
    if (subtitle) {
      subtitle.textContent = `Esperado en caja: ${money(summary.expected)}`;
    }
    const amountInput = $("#cash-close-amount");
    if (amountInput) amountInput.value = String(Math.round(summary.expected));
    cashCloseModal.classList.remove("hidden");
    cashCloseModal.classList.add("flex");
    document.body.style.overflow = "hidden";
    amountInput?.focus();
    amountInput?.select();
  }

  function closeCashCloseModal() {
    if (!cashCloseModal) return;
    cashCloseModal.classList.add("hidden");
    cashCloseModal.classList.remove("flex");
    document.body.style.overflow = "";
  }

  bind("#cash-close-btn", "click", openCashCloseModal);
  bind("#close-cash-close-modal", "click", closeCashCloseModal);
  bind("#cancel-cash-close", "click", closeCashCloseModal);

  if (cashCloseForm) {
    cashCloseForm.addEventListener("submit", async event => {
      event.preventDefault();
      const summary = getCashSummary();
      if (!summary.isOpen) {
        toast("No hay caja abierta hoy.");
        return;
      }

      const counted = Number($("#cash-close-amount")?.value);
      if (!Number.isFinite(counted) || counted < 0) {
        toast("El monto contado debe ser un número mayor o igual a 0.");
        $("#cash-close-amount")?.focus();
        return;
      }

      const difference = counted - summary.expected;
      closeCashCloseModal();

      const confirmed = await confirmDialog(
        `¿Cerrar caja del día?\n\nEsperado: ${money(summary.expected)}\nContado: ${money(counted)}\nDiferencia: ${difference >= 0 ? "+" : ""}${money(difference)}`,
        { title: "Cerrar caja", acceptText: "Cerrar caja" }
      );
      if (!confirmed) return;

      const cash = loadCash();
      cash.history.push({
        date: cash.current.date,
        initialAmount: cash.current.initialAmount,
        expected: summary.expected,
        counted,
        difference,
        closedAt: new Date().toISOString()
      });
      cash.current = null;
      saveCash(cash);
      renderCash();
      toast(`Caja cerrada. Diferencia: ${difference >= 0 ? "+" : ""}${money(difference)}.`);
    });
  }

  bind("#cash-add-movement-btn", "click", openCashMovementModal);
  bind("#close-cash-movement-modal", "click", closeCashMovementModal);
  bind("#cancel-cash-movement", "click", closeCashMovementModal);

  document.querySelectorAll(".cash-type-option").forEach(btn => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.cashType;
      $("#cash-movement-type").value = type;
      document.querySelectorAll(".cash-type-option").forEach(b => {
        const active = b.dataset.cashType === type;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-checked", active ? "true" : "false");
        b.classList.toggle("border-emerald-500", active && type === "ingreso");
        b.classList.toggle("bg-emerald-50", active && type === "ingreso");
        b.classList.toggle("text-emerald-700", active && type === "ingreso");
        b.classList.toggle("border-red-500", active && type === "egreso");
        b.classList.toggle("bg-red-50", active && type === "egreso");
        b.classList.toggle("text-red-700", active && type === "egreso");
        b.classList.toggle("border-slate-300", !active);
        b.classList.toggle("bg-white", !active);
        b.classList.toggle("text-slate-700", !active);
      });
    });
  });

  bind("#cash-movement-form", "submit", event => {
    event.preventDefault();
    const type = $("#cash-movement-type").value;
    const amount = Number($("#cash-movement-amount")?.value);
    const reason = ($("#cash-movement-reason")?.value || "").trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      toast("El monto debe ser mayor a 0.");
      $("#cash-movement-amount")?.focus();
      return;
    }
    if (!reason) {
      toast("Debes ingresar un motivo.");
      $("#cash-movement-reason")?.focus();
      return;
    }

    const cash = loadCash();
    if (!cash.current) {
      toast("Primero debes abrir la caja.");
      return;
    }

    cash.current.movements = cash.current.movements || [];
    cash.current.movements.push({
      id: Date.now() + Math.random(),
      date: new Date().toISOString(),
      type: type === "egreso" ? "egreso" : "ingreso",
      amount,
      reason
    });
    saveCash(cash);
    closeCashMovementModal();
    renderCash();
    toast(type === "egreso" ? "Egreso registrado." : "Ingreso registrado.");
  });

  // ============================================================
  // Cerrar sesión
  // ============================================================
  bind("#logout-btn", "click", async () => {
    const confirmed = await confirmDialog(
      "¿Estás seguro de cerrar sesión? Se cerrará la aplicación.",
      { title: "Cerrar sesión", acceptText: "Cerrar sesión" }
    );
    if (!confirmed) return;

    try {
      window.close();
    } catch (_) { /* noop */ }

    // Fallback: si la ventana no se cierra (algunos navegadores/Electron),
    // recarga la app para volver al estado inicial.
    setTimeout(() => {
      window.location.reload();
    }, 200);
  });

  // ============================================================
  // Modo oscuro: toggle + persistencia
  // ============================================================
  const THEME_KEY = "inventory.theme";
  const themeToggle = $("#theme-toggle");

  function applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    if (themeToggle) {
      themeToggle.setAttribute(
        "aria-label",
        isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"
      );
      themeToggle.setAttribute(
        "title",
        isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"
      );
    }
  }

  function getCurrentTheme() {
    return document.documentElement.classList.contains("dark") ? "dark" : "light";
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) { /* noop */ }
  }

  // Sincroniza el estado del botón con el tema actual (aplicado por el script inline)
  applyTheme(getCurrentTheme());

  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      const next = getCurrentTheme() === "dark" ? "light" : "dark";
      applyTheme(next);
      saveTheme(next);
    });
  }

  // Carga inicial: espera a que inventoryAPI esté disponible
  let attempts = 0;
  const tryRefresh = () => {
    if (window.inventoryAPI) {
      refresh();
    } else if (attempts < 20) {
      attempts++;
      console.warn(`[init] inventoryAPI aún no disponible, reintento ${attempts}...`);
      setTimeout(tryRefresh, 150);
    } else {
      console.error("[init] inventoryAPI nunca estuvo disponible.");
    }
  };
  tryRefresh();
}

console.log("[app.js] Script cargado. readyState =", document.readyState);

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
