// ============================================================
// Reportes — vista con gráficos SVG (sin dependencias externas)
// ============================================================
(function () {
  "use strict";

  const REPORTS_SALES_KEY = "inventory.sales";
  const REPORTS_MOVEMENTS_KEY = "inventory.movements";
  const REPORTS_CLIENTS_KEY = "inventory.clients";
  const REPORTS_CLIENT_MOVEMENTS_KEY = "inventory.clientMovements";

  function safeParse(key, fallback) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "null");
      return raw == null ? fallback : raw;
    } catch (_) {
      return fallback;
    }
  }

  function fmtMoney(v) {
    return new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency: "CLP",
      maximumFractionDigits: 0
    }).format(Number(v) || 0);
  }

  function fmtNum(v, decimals = 0) {
    return new Intl.NumberFormat("es-CL", {
      maximumFractionDigits: decimals
    }).format(Number(v) || 0);
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
  }

  function getProducts() {
    // Los productos vienen del backend (SQLite) vía inventoryAPI
    return Array.isArray(window.__reportsProducts) ? window.__reportsProducts : [];
  }

  // ---------- Tooltip global ----------
  let tooltipEl = null;

  function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.id = "reports-tooltip";
    tooltipEl.style.cssText = `
      position: fixed;
      z-index: 9999;
      pointer-events: none;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(15, 23, 42, 0.95);
      color: #f8fafc;
      font-size: 12px;
      line-height: 1.35;
      box-shadow: 0 10px 25px -5px rgba(0,0,0,0.35);
      opacity: 0;
      transform: translate(-50%, -120%);
      transition: opacity 120ms ease;
      max-width: 240px;
      white-space: nowrap;
    `;
    document.body.appendChild(tooltipEl);
    return tooltipEl;
  }

  function showTooltip(html, x, y) {
    const el = ensureTooltip();
    el.innerHTML = html;
    el.style.left = x + "px";
    el.style.top = y + "px";
    el.style.opacity = "1";
  }

  function hideTooltip() {
    if (!tooltipEl) return;
    tooltipEl.style.opacity = "0";
  }

  // ---------- Panel de detalle (al hacer clic en un gráfico) ----------
  function renderDetailPanel(container, title, rows) {
    if (!container) return;
    const existing = container.querySelector(".report-detail-panel");
    if (existing) existing.remove();

    const panel = document.createElement("div");
    panel.className = "report-detail-panel mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-sm";
    panel.innerHTML = `
      <div class="mb-2 flex items-center justify-between gap-2">
        <p class="font-semibold text-slate-900">${esc(title)}</p>
        <button type="button" class="report-detail-close rounded-lg px-2 py-0.5 text-xs font-semibold text-slate-500 hover:bg-white hover:text-slate-800">Cerrar ✕</button>
      </div>
      <div class="space-y-1">
        ${rows.map(r => `
          <div class="flex items-center justify-between gap-3">
            <span class="text-slate-600">${esc(r.label)}</span>
            <span class="font-semibold text-slate-900">${r.value}</span>
          </div>
        `).join("")}
      </div>
    `;
    panel.querySelector(".report-detail-close").addEventListener("click", () => panel.remove());
    container.appendChild(panel);
  }

  // ---------- Gráfico de barras verticales ----------
  function barChartSVG(data, { height = 220, color = "#6366f1", labelColor = "#64748b" } = {}) {
    if (!data.length) {
      return `<p class="py-8 text-center text-sm text-slate-500">Sin datos para mostrar.</p>`;
    }
    const width = 640;
    const padL = 40, padR = 16, padT = 16, padB = 48;
    const chartW = width - padL - padR;
    const chartH = height - padT - padB;
    const max = Math.max(...data.map(d => d.value), 1);
    const barW = chartW / data.length * 0.6;
    const gap = chartW / data.length;

    const bars = data.map((d, i) => {
      const h = (d.value / max) * chartH;
      const x = padL + i * gap + (gap - barW) / 2;
      const y = padT + chartH - h;
      const label = String(d.label || "").slice(0, 10);
      return `
        <g class="report-bar" data-chart="category" data-label="${esc(d.label)}" data-value="${d.value}"
           style="cursor:pointer">
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="${color}" opacity="0.85"
            class="report-bar-rect" style="transition: opacity 150ms ease, transform 150ms ease; transform-origin: ${x + barW / 2}px ${padT + chartH}px;">
          </rect>
          <text x="${x + barW / 2}" y="${padT + chartH + 16}" text-anchor="middle"
            font-size="10" fill="${labelColor}" style="pointer-events:none">${esc(label)}</text>
          <text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle"
            font-size="10" font-weight="600" fill="${labelColor}" style="pointer-events:none">${fmtNum(d.value, 0)}</text>
        </g>
      `;
    }).join("");

    return `
      <svg viewBox="0 0 ${width} ${height}" class="w-full" role="img" aria-label="Gráfico de barras">
        <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}"
          stroke="#cbd5e1" stroke-width="1"/>
        ${bars}
      </svg>
    `;
  }

  // ---------- Gráfico de dona ----------
  function donutChartSVG(segments, { size = 200, thickness = 28 } = {}) {
    const total = segments.reduce((s, x) => s + x.value, 0);
    if (total <= 0) {
      return `<p class="py-8 text-center text-sm text-slate-500">Sin datos para mostrar.</p>`;
    }
    const r = (size - thickness) / 2;
    const cx = size / 2, cy = size / 2;
    const circ = 2 * Math.PI * r;
    let offset = 0;

    const arcs = segments.map(seg => {
      const frac = seg.value / total;
      const dash = frac * circ;
      const el = `
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none"
          stroke="${seg.color}" stroke-width="${thickness}"
          stroke-dasharray="${dash} ${circ - dash}"
          stroke-dashoffset="${-offset}"
          transform="rotate(-90 ${cx} ${cy})"
          class="report-donut-seg" data-chart="stock" data-label="${esc(seg.label)}" data-value="${seg.value}"
          style="cursor:pointer; transition: stroke-width 150ms ease, opacity 150ms ease;">
        </circle>
      `;
      offset += dash;
      return el;
    }).join("");

    const legend = segments.map(seg => `
      <div class="report-donut-legend flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs transition hover:bg-slate-100"
           data-chart="stock" data-label="${esc(seg.label)}" data-value="${seg.value}">
        <span class="inline-block h-3 w-3 rounded-sm" style="background:${seg.color}"></span>
        <span class="text-slate-600">${esc(seg.label)}</span>
        <span class="ml-auto font-semibold text-slate-800">${fmtNum(seg.value, 0)}</span>
      </div>
    `).join("");

    return `
      <div class="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="shrink-0" role="img" aria-label="Gráfico de dona">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="${thickness}"/>
          ${arcs}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="20" font-weight="700" fill="#0f172a">${fmtNum(total, 0)}</text>
          <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="10" fill="#64748b">TOTAL</text>
        </svg>
        <div class="flex w-full flex-col gap-1.5">${legend}</div>
      </div>
    `;
  }

  // ---------- Gráfico de líneas ----------
  function lineChartSVG(points, { height = 220, color = "#10b981" } = {}) {
    if (!points.length) {
      return `<p class="py-8 text-center text-sm text-slate-500">Sin datos para mostrar.</p>`;
    }
    const width = 640;
    const padL = 48, padR = 16, padT = 16, padB = 40;
    const chartW = width - padL - padR;
    const chartH = height - padT - padB;
    const max = Math.max(...points.map(p => p.value), 1);
    const stepX = points.length > 1 ? chartW / (points.length - 1) : 0;

    const coords = points.map((p, i) => {
      const x = padL + i * stepX;
      const y = padT + chartH - (p.value / max) * chartH;
      return { x, y, ...p };
    });

    const path = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");
    const area = `${path} L ${coords[coords.length - 1].x} ${padT + chartH} L ${coords[0].x} ${padT + chartH} Z`;

    const dots = coords.map(c => `
      <g class="report-line-point" data-chart="sales" data-label="${esc(c.label)}" data-value="${c.value}"
         style="cursor:pointer">
        <circle cx="${c.x}" cy="${c.y}" r="10" fill="transparent"/>
        <circle cx="${c.x}" cy="${c.y}" r="4" fill="${color}"
          class="report-line-dot" style="transition: r 150ms ease, opacity 150ms ease;"/>
        <text x="${c.x}" y="${padT + chartH + 16}" text-anchor="middle"
          font-size="10" fill="#64748b" style="pointer-events:none">${esc(c.label)}</text>
      </g>
    `).join("");

    return `
      <svg viewBox="0 0 ${width} ${height}" class="w-full" role="img" aria-label="Gráfico de líneas">
        <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}"
          stroke="#cbd5e1" stroke-width="1"/>
        <path d="${area}" fill="${color}" opacity="0.12"/>
        <path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
      </svg>
    `;
  }

  // ---------- Gráfico de barras horizontales ----------
  function hBarChartSVG(data, { color = "#8b5cf6" } = {}) {
    if (!data.length) {
      return `<p class="py-8 text-center text-sm text-slate-500">Sin datos para mostrar.</p>`;
    }
    const max = Math.max(...data.map(d => d.value), 1);
    return data.map(d => {
      const pct = (d.value / max) * 100;
      return `
        <div class="report-hbar mb-2 cursor-pointer rounded-lg p-1 transition hover:bg-slate-50"
             data-chart="top" data-label="${esc(d.label)}" data-value="${d.value}">
          <div class="mb-1 flex items-center justify-between text-xs">
            <span class="truncate font-medium text-slate-700">${esc(d.label)}</span>
            <span class="ml-2 shrink-0 font-semibold text-slate-900">${fmtMoney(d.value)}</span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div class="h-full rounded-full report-hbar-fill" style="width:${pct}%;background:${color};transition: width 300ms ease, filter 150ms ease;"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  // ---------- Cálculo de datos ----------
  function computeReportData() {
    const products = getProducts();
    const sales = safeParse(REPORTS_SALES_KEY, []);
    const clients = safeParse(REPORTS_CLIENTS_KEY, []);
    const clientMovements = safeParse(REPORTS_CLIENT_MOVEMENTS_KEY, []);

    // KPIs
    const totalProducts = products.length;
    const totalStockValue = products.reduce(
      (s, p) => s + (Number(p.stock) || 0) * (Number(p.cost_price) || 0), 0
    );
    const totalSaleValue = products.reduce(
      (s, p) => s + (Number(p.stock) || 0) * (Number(p.sale_price) || 0), 0
    );
    const lowStock = products.filter(p => Number(p.stock) <= 5).length;

    const today = new Date().toISOString().slice(0, 10);
    const todaySales = sales
      .filter(s => String(s.date || "").slice(0, 10) === today)
      .reduce((s, x) => s + (Number(x.total) || 0), 0);

    const totalDebt = clients.reduce((sum, c) => {
      const bal = clientMovements
        .filter(m => Number(m.clientId) === Number(c.id))
        .reduce((s, m) => {
          const amt = Number(m.amount) || 0;
          return m.type === "pago" ? s - amt : s + amt;
        }, 0);
      return sum + Math.max(0, bal);
    }, 0);

    // Productos por categoría
    const byCategory = {};
    products.forEach(p => {
      const cat = p.category || "General";
      byCategory[cat] = (byCategory[cat] || 0) + 1;
    });
    const categoryData = Object.entries(byCategory)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);

    // Distribución de stock
    const stockOk = products.filter(p => Number(p.stock) > 5).length;
    const stockLow = products.filter(p => Number(p.stock) > 0 && Number(p.stock) <= 5).length;
    const stockOut = products.filter(p => Number(p.stock) <= 0).length;
    const stockSegments = [
      { label: "Disponible", value: stockOk, color: "#10b981" },
      { label: "Stock bajo", value: stockLow, color: "#f59e0b" },
      { label: "Sin stock", value: stockOut, color: "#ef4444" }
    ].filter(s => s.value > 0);

    // Ventas últimos 7 días
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit" });
      const value = sales
        .filter(s => String(s.date || "").slice(0, 10) === iso)
        .reduce((s, x) => s + (Number(x.total) || 0), 0);
      days.push({ label, value });
    }

    // Top 5 productos por valor en stock
    const topProducts = products
      .map(p => ({
        label: p.name,
        value: (Number(p.stock) || 0) * (Number(p.cost_price) || 0)
      }))
      .filter(p => p.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    // Clientes con deuda
    const clientsWithDebt = clients.map(c => {
      const bal = clientMovements
        .filter(m => Number(m.clientId) === Number(c.id))
        .reduce((s, m) => {
          const amt = Number(m.amount) || 0;
          return m.type === "pago" ? s - amt : s + amt;
        }, 0);
      return { name: c.name, phone: c.phone || "—", balance: bal };
    }).filter(c => c.balance > 0).sort((a, b) => b.balance - a.balance);

    return {
      kpis: {
        totalProducts,
        totalStockValue,
        totalSaleValue,
        lowStock,
        todaySales,
        totalDebt
      },
      categoryData,
      stockSegments,
      days,
      topProducts,
      clientsWithDebt
    };
  }

  // ---------- Render principal ----------
  function renderReports() {
    const container = document.getElementById("reports-content");
    if (!container) return;

    const data = computeReportData();
    const { kpis } = data;

    container.innerHTML = `
      <!-- KPIs -->
      <section class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article class="stat-card">
          <div class="flex items-center justify-between">
            <p class="text-sm text-slate-500">Productos</p>
            <span class="icon-tile bg-indigo-50 text-indigo-600">▤</span>
          </div>
          <p class="mt-4 text-3xl font-semibold tracking-tight text-slate-900">${fmtNum(kpis.totalProducts)}</p>
          <p class="mt-1 text-xs text-slate-400">En el catálogo</p>
        </article>
        <article class="stat-card">
          <div class="flex items-center justify-between">
            <p class="text-sm text-slate-500">Valor inventario</p>
            <span class="icon-tile bg-violet-50 text-violet-600">$</span>
          </div>
          <p class="mt-4 text-3xl font-semibold tracking-tight text-slate-900">${fmtMoney(kpis.totalStockValue)}</p>
          <p class="mt-1 text-xs text-slate-400">A costo</p>
        </article>
        <article class="stat-card">
          <div class="flex items-center justify-between">
            <p class="text-sm text-slate-500">Ventas hoy</p>
            <span class="icon-tile bg-emerald-50 text-emerald-600">↗</span>
          </div>
          <p class="mt-4 text-3xl font-semibold tracking-tight text-slate-900">${fmtMoney(kpis.todaySales)}</p>
          <p class="mt-1 text-xs text-slate-400">Total del día</p>
        </article>
        <article class="stat-card">
          <div class="flex items-center justify-between">
            <p class="text-sm text-slate-500">Deuda clientes</p>
            <span class="icon-tile bg-amber-50 text-amber-600">!</span>
          </div>
          <p class="mt-4 text-3xl font-semibold tracking-tight text-slate-900">${fmtMoney(kpis.totalDebt)}</p>
          <p class="mt-1 text-xs text-slate-400">Fiados pendientes</p>
        </article>
      </section>

      <!-- Gráficos principales -->
      <section class="grid gap-4 lg:grid-cols-2">
        <article class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 class="font-semibold text-slate-900">Productos por categoría</h3>
          <p class="mt-1 text-xs text-slate-500">Cantidad de productos registrados en cada categoría.</p>
          <div class="mt-4">
            ${barChartSVG(data.categoryData)}
          </div>
        </article>

        <article class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 class="font-semibold text-slate-900">Estado del stock</h3>
          <p class="mt-1 text-xs text-slate-500">Distribución de productos según disponibilidad.</p>
          <div class="mt-4">
            ${donutChartSVG(data.stockSegments)}
          </div>
        </article>
      </section>

      <!-- Ventas últimos 7 días -->
      <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 class="font-semibold text-slate-900">Ventas de los últimos 7 días</h3>
        <p class="mt-1 text-xs text-slate-500">Evolución diaria del total vendido.</p>
        <div class="mt-4">
          ${lineChartSVG(data.days)}
        </div>
      </section>

      <!-- Top productos + clientes con deuda -->
      <section class="grid gap-4 lg:grid-cols-2">
        <article class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 class="font-semibold text-slate-900">Top 5 productos por valor en stock</h3>
          <p class="mt-1 text-xs text-slate-500">Productos con mayor capital inmovilizado.</p>
          <div class="mt-4">
            ${hBarChartSVG(data.topProducts)}
          </div>
        </article>

        <article class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 class="font-semibold text-slate-900">Clientes con deuda</h3>
          <p class="mt-1 text-xs text-slate-500">Saldos pendientes por cliente.</p>
          <div class="mt-4 max-h-64 overflow-auto">
            ${data.clientsWithDebt.length
              ? `<table class="w-full text-left text-sm">
                  <thead class="text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th class="pb-2 font-semibold">Cliente</th>
                      <th class="pb-2 font-semibold">Teléfono</th>
                      <th class="pb-2 text-right font-semibold">Saldo</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${data.clientsWithDebt.map(c => `
                      <tr>
                        <td class="py-2 font-medium text-slate-800">${esc(c.name)}</td>
                        <td class="py-2 text-slate-600">${esc(c.phone)}</td>
                        <td class="py-2 text-right font-semibold text-amber-700">${fmtMoney(c.balance)}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>`
              : `<p class="py-8 text-center text-sm text-slate-500">No hay clientes con deuda pendiente.</p>`
            }
          </div>
        </article>
      </section>
    `;

    // Adjunta la interactividad a los gráficos recién renderizados
    attachChartInteractivity(container);
  }

  // ---------- Interactividad: hover, tooltip y click ----------
  function attachChartInteractivity(container) {
    if (!container) return;

    // Hover: muestra tooltip y resalta el elemento
    container.addEventListener("mousemove", event => {
      const target = event.target.closest("[data-chart]");
      if (!target) {
        hideTooltip();
        return;
      }

      const chart = target.dataset.chart;
      const label = target.dataset.label || "";
      const value = Number(target.dataset.value) || 0;

      let html = "";
      if (chart === "category") {
        html = `<strong>${esc(label)}</strong><br>${fmtNum(value, 0)} producto${value === 1 ? "" : "s"}`;
      } else if (chart === "stock") {
        html = `<strong>${esc(label)}</strong><br>${fmtNum(value, 0)} producto${value === 1 ? "" : "s"}`;
      } else if (chart === "sales") {
        html = `<strong>${esc(label)}</strong><br>${fmtMoney(value)}`;
      } else if (chart === "top") {
        html = `<strong>${esc(label)}</strong><br>${fmtMoney(value)} en stock`;
      }

      showTooltip(html, event.clientX, event.clientY);

      // Resalta el elemento activo
      container.querySelectorAll(".is-hovered").forEach(el => el.classList.remove("is-hovered"));
      target.classList.add("is-hovered");

      if (chart === "category") {
        const rect = target.querySelector(".report-bar-rect");
        if (rect) rect.style.opacity = "1";
      } else if (chart === "stock") {
        target.style.strokeWidth = "34";
      } else if (chart === "sales") {
        const dot = target.querySelector(".report-line-dot");
        if (dot) dot.setAttribute("r", "6");
      } else if (chart === "top") {
        const fill = target.querySelector(".report-hbar-fill");
        if (fill) fill.style.filter = "brightness(1.15)";
      }
    });

    container.addEventListener("mouseleave", () => {
      hideTooltip();
      container.querySelectorAll(".is-hovered").forEach(el => {
        el.classList.remove("is-hovered");
        const rect = el.querySelector(".report-bar-rect");
        if (rect) rect.style.opacity = "0.85";
        if (el.classList.contains("report-donut-seg")) el.style.strokeWidth = "";
        const dot = el.querySelector(".report-line-dot");
        if (dot) dot.setAttribute("r", "4");
        const fill = el.querySelector(".report-hbar-fill");
        if (fill) fill.style.filter = "";
      });
    });

    // Click: muestra panel de detalle debajo del gráfico
    container.addEventListener("click", event => {
      const target = event.target.closest("[data-chart]");
      if (!target) return;

      const chart = target.dataset.chart;
      const label = target.dataset.label || "";
      const value = Number(target.dataset.value) || 0;

      // Encuentra el contenedor del gráfico (article) para insertar el panel
      const article = target.closest("article");
      if (!article) return;

      const data = computeReportData();
      let title = "";
      let rows = [];

      if (chart === "category") {
        const products = getProducts().filter(p => (p.category || "General") === label);
        title = `Categoría: ${label}`;
        rows = [
          { label: "Productos en esta categoría", value: fmtNum(products.length) },
          { label: "Unidades totales", value: fmtNum(products.reduce((s, p) => s + (Number(p.stock) || 0), 0), 2) },
          { label: "Valor a costo", value: fmtMoney(products.reduce((s, p) => s + (Number(p.stock) || 0) * (Number(p.cost_price) || 0), 0)) },
          { label: "Valor a venta", value: fmtMoney(products.reduce((s, p) => s + (Number(p.stock) || 0) * (Number(p.sale_price) || 0), 0)) }
        ];
      } else if (chart === "stock") {
        const products = getProducts();
        let filtered = [];
        if (label === "Disponible") filtered = products.filter(p => Number(p.stock) > 5);
        else if (label === "Stock bajo") filtered = products.filter(p => Number(p.stock) > 0 && Number(p.stock) <= 5);
        else if (label === "Sin stock") filtered = products.filter(p => Number(p.stock) <= 0);
        title = `Estado: ${label}`;
        rows = [
          { label: "Productos", value: fmtNum(filtered.length) },
          { label: "Valor a costo", value: fmtMoney(filtered.reduce((s, p) => s + (Number(p.stock) || 0) * (Number(p.cost_price) || 0), 0)) }
        ];
        if (filtered.length && filtered.length <= 8) {
          filtered.forEach(p => rows.push({
            label: p.name,
            value: `${fmtNum(p.stock, 2)} ${p.unit === "kg" ? "kg" : "un."}`
          }));
        }
      } else if (chart === "sales") {
        const sales = safeParse(REPORTS_SALES_KEY, []);
        const daySales = sales.filter(s => {
          const d = new Date(s.date);
          const lbl = d.toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit" });
          return lbl === label;
        });
        title = `Ventas del ${label}`;
        const byMethod = daySales.reduce((acc, s) => {
          const m = s.method || "efectivo";
          acc[m] = (acc[m] || 0) + (Number(s.total) || 0);
          return acc;
        }, {});
        rows = [
          { label: "Total del día", value: fmtMoney(value) },
          { label: "Cantidad de ventas", value: fmtNum(daySales.length) },
          { label: "Efectivo", value: fmtMoney(byMethod.efectivo || 0) },
          { label: "Débito", value: fmtMoney(byMethod.debito || 0) },
          { label: "Transferencia", value: fmtMoney(byMethod.transferencia || 0) }
        ];
      } else if (chart === "top") {
        const product = getProducts().find(p => p.name === label);
        title = `Producto: ${label}`;
        if (product) {
          rows = [
            { label: "Stock actual", value: `${fmtNum(product.stock, 2)} ${product.unit === "kg" ? "kg" : "un."}` },
            { label: "Costo unitario", value: fmtMoney(product.cost_price) },
            { label: "Precio venta", value: fmtMoney(product.sale_price) },
            { label: "Valor en stock (costo)", value: fmtMoney((Number(product.stock) || 0) * (Number(product.cost_price) || 0)) },
            { label: "Valor en stock (venta)", value: fmtMoney((Number(product.stock) || 0) * (Number(product.sale_price) || 0)) }
          ];
        }
      }

      renderDetailPanel(article, title, rows);
    });
  }

  // Expone la función para que app.js la invoque al mostrar la vista
  window.renderReports = renderReports;
})();
