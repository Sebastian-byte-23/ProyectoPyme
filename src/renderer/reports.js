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

  // ---------- Estado del filtro de stock ----------
  let stockFilter = null; // null | "out" | "low" | "ok"

  // ---------- Tooltip global ----------
  let tooltipEl = null;

  function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.id = "reports-tooltip";
    tooltipEl.className = "report-tooltip";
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
    panel.className = "report-detail-panel mt-4 rounded-xl p-4 text-sm";
    panel.innerHTML = `
      <div class="mb-3 flex items-center justify-between gap-2">
        <p class="report-detail-title font-semibold">${esc(title)}</p>
        <button type="button" class="report-detail-close rounded-lg px-2 py-1 text-xs font-semibold">Cerrar ✕</button>
      </div>
      <div class="space-y-1.5">
        ${rows.map(r => `
          <div class="report-detail-row flex items-center justify-between gap-3">
            <span class="report-detail-label">${esc(r.label)}</span>
            <span class="report-detail-value font-semibold">${r.value}</span>
          </div>
        `).join("")}
      </div>
    `;
    panel.querySelector(".report-detail-close").addEventListener("click", () => panel.remove());
    container.appendChild(panel);
  }

  // ---------- Gráfico de barras verticales ----------
  function barChartSVG(data, { height = 220, color = "#6366f1" } = {}) {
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
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="${color}" opacity="0.9"
            class="report-bar-rect" style="transition: opacity 150ms ease, transform 150ms ease; transform-origin: ${x + barW / 2}px ${padT + chartH}px;">
          </rect>
          <text x="${x + barW / 2}" y="${padT + chartH + 16}" text-anchor="middle"
            font-size="11" font-weight="500" class="report-axis-label" style="pointer-events:none">${esc(label)}</text>
          <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle"
            font-size="11" font-weight="700" class="report-axis-value" style="pointer-events:none">${fmtNum(d.value, 0)}</text>
        </g>
      `;
    }).join("");

    return `
      <svg viewBox="0 0 ${width} ${height}" class="w-full" role="img" aria-label="Gráfico de barras">
        <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}"
          class="report-axis-line" stroke-width="1"/>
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
      <div class="report-donut-legend flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition"
           data-chart="stock" data-label="${esc(seg.label)}" data-value="${seg.value}">
        <span class="inline-block h-3 w-3 shrink-0 rounded-sm" style="background:${seg.color}"></span>
        <span class="report-legend-label">${esc(seg.label)}</span>
        <span class="report-legend-value ml-auto">${fmtNum(seg.value, 0)}</span>
      </div>
    `).join("");

    return `
      <div class="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="shrink-0" role="img" aria-label="Gráfico de dona">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" class="report-donut-track" stroke-width="${thickness}"/>
          ${arcs}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="22" font-weight="700" class="report-donut-total">${fmtNum(total, 0)}</text>
          <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="10" font-weight="600" class="report-donut-caption">TOTAL</text>
        </svg>
        <div class="flex w-full flex-col gap-1">${legend}</div>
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
        <circle cx="${c.x}" cy="${c.y}" r="12" fill="transparent"/>
        <circle cx="${c.x}" cy="${c.y}" r="5" fill="${color}" stroke="#fff" stroke-width="2"
          class="report-line-dot" style="transition: r 150ms ease, opacity 150ms ease;"/>
        <text x="${c.x}" y="${padT + chartH + 18}" text-anchor="middle"
          font-size="11" font-weight="500" class="report-axis-label" style="pointer-events:none">${esc(c.label)}</text>
      </g>
    `).join("");

    return `
      <svg viewBox="0 0 ${width} ${height}" class="w-full" role="img" aria-label="Gráfico de líneas">
        <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}"
          class="report-axis-line" stroke-width="1"/>
        <path d="${area}" fill="${color}" opacity="0.18"/>
        <path d="${path}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
      </svg>
    `;
  }

  // ---------- Gráfico de barras verticales con colores por estado ----------
  function stockBarChartSVG(data, { height = 260 } = {}) {
    if (!data.length) {
      return `<p class="py-8 text-center text-sm text-slate-500">Sin datos para mostrar.</p>`;
    }
    const barSlot = 44;
    const padL = 40, padR = 16, padT = 24, padB = 90;
    const width = Math.max(640, padL + padR + data.length * barSlot);
    const chartW = width - padL - padR;
    const chartH = height - padT - padB;
    const max = Math.max(...data.map(d => d.value), 1);
    const barW = barSlot * 0.6;
    const gap = chartW / data.length;

    const bars = data.map((d, i) => {
      const h = Math.max(2, (d.value / max) * chartH);
      const x = padL + i * gap + (gap - barW) / 2;
      const y = padT + chartH - h;
      const color = d.value <= 0
        ? "#ef4444"
        : d.value <= d.minStock
          ? "#f59e0b"
          : "#10b981";
      const label = String(d.label || "");
      const shortLabel = label.length > 12 ? label.slice(0, 11) + "…" : label;
      return `
        <g class="report-bar" data-chart="lowstock" data-label="${esc(d.label)}" data-value="${d.value}"
           style="cursor:pointer">
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="${color}" opacity="0.9"
            class="report-bar-rect" style="transition: opacity 150ms ease;">
          </rect>
          <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle"
            font-size="10" font-weight="700" class="report-axis-value" style="pointer-events:none">${fmtNum(d.value, 0)}</text>
          <text x="${x + barW / 2}" y="${padT + chartH + 14}" text-anchor="middle"
            font-size="9" font-weight="500" class="report-axis-label"
            transform="rotate(-45 ${x + barW / 2} ${padT + chartH + 14})"
            style="pointer-events:none">${esc(shortLabel)}</text>
        </g>
      `;
    }).join("");

    return `
      <div class="overflow-x-auto">
        <svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" class="max-w-none" role="img" aria-label="Gráfico de stock por producto">
          <line x1="${padL}" y1="${padT + chartH}" x2="${width - padR}" y2="${padT + chartH}"
            class="report-axis-line" stroke-width="1"/>
          ${bars}
        </svg>
      </div>
    `;
  }

  // ---------- Gráfico de barras horizontales ----------
  function hBarChartSVG(data, {
    color = "#8b5cf6",
    chartKey = "top",
    valueFormatter = fmtMoney,
    showRanking = false,
    showPercent = false,
    total = 0,
    subtitleFn = null
  } = {}) {
    if (!data.length) {
      return `<p class="py-8 text-center text-sm text-slate-500">Sin datos para mostrar.</p>`;
    }
    const max = Math.max(...data.map(d => d.value), 1);
    return data.map((d, i) => {
      const pct = (d.value / max) * 100;
      const sharePct = total > 0 ? (d.value / total) * 100 : 0;
      const rank = showRanking
        ? `<span class="report-hbar-rank">#${i + 1}</span>`
        : "";
      const percentBadge = showPercent && total > 0
        ? `<span class="report-hbar-percent">${sharePct.toFixed(1)}%</span>`
        : "";
      const subtitle = subtitleFn ? subtitleFn(d) : "";
      return `
        <div class="report-hbar mb-2 cursor-pointer rounded-lg p-2 transition"
             data-chart="${chartKey}" data-label="${esc(d.label)}" data-value="${d.value}">
          <div class="mb-1.5 flex items-center justify-between gap-2 text-xs">
            <span class="report-hbar-label flex min-w-0 items-center gap-1.5 font-semibold">
              ${rank}
              <span class="truncate">${esc(d.label)}</span>
            </span>
            <span class="report-hbar-value ml-2 flex shrink-0 items-center gap-1.5 font-bold">
              ${percentBadge}
              <span>${valueFormatter(d)}</span>
            </span>
          </div>
          ${subtitle ? `<p class="report-hbar-sub mb-1.5 text-[11px]">${subtitle}</p>` : ""}
          <div class="report-hbar-track h-2.5 w-full overflow-hidden rounded-full">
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
    const allByStockValue = products
      .map(p => ({
        label: p.name,
        value: (Number(p.stock) || 0) * (Number(p.cost_price) || 0),
        stock: Number(p.stock) || 0,
        unit: p.unit === "kg" ? "kg" : "un.",
        cost: Number(p.cost_price) || 0,
        sale: Number(p.sale_price) || 0
      }))
      .filter(p => p.value > 0)
      .sort((a, b) => b.value - a.value);

    const topProducts = allByStockValue.slice(0, 5);
    const topProductsTotal = allByStockValue.reduce((s, p) => s + p.value, 0);

    // Todos los productos ordenados por stock (de menor a mayor)
    const lowestStockProducts = products
      .map(p => ({
        label: p.name,
        value: Number(p.stock) || 0,
        unit: p.unit === "kg" ? "kg" : "un.",
        minStock: Number(p.min_stock) || 0,
        category: p.category || "General"
      }))
      .sort((a, b) => a.value - b.value);

    // Top 5 productos más vendidos del mes actual (por cantidad)
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const monthSales = sales.filter(s => String(s.date || "").slice(0, 7) === monthPrefix);

    const soldByProduct = {};
    monthSales.forEach(s => {
      const detail = Array.isArray(s.itemsDetail) ? s.itemsDetail : [];
      detail.forEach(it => {
        const key = it.id != null ? `id:${it.id}` : `name:${it.name}`;
        if (!soldByProduct[key]) {
          soldByProduct[key] = {
            name: it.name || "Producto",
            unit: it.unit === "kg" ? "kg" : "un.",
            qty: 0,
            amount: 0
          };
        }
        soldByProduct[key].qty += Number(it.qty) || 0;
        soldByProduct[key].amount += (Number(it.qty) || 0) * (Number(it.price) || 0);
      });
    });

    const topSoldThisMonth = Object.values(soldByProduct)
      .filter(p => p.qty > 0)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5)
      .map(p => ({
        label: p.name,
        value: p.qty,
        unit: p.unit,
        amount: p.amount
      }));

    const monthLabel = now.toLocaleDateString("es-CL", { month: "long", year: "numeric" });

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
      topProductsTotal,
      lowestStockProducts,
      topSoldThisMonth,
      monthLabel,
      clientsWithDebt
    };
  }

  // ---------- Render del gráfico de stock según el filtro activo ----------
  function renderStockChartByFilter(allProducts) {
    if (!stockFilter) {
      return `<p class="py-10 text-center text-sm text-slate-500">
        Selecciona un estado arriba para ver los productos correspondientes.
      </p>`;
    }

    let filtered = [];
    if (stockFilter === "out") {
      filtered = allProducts.filter(p => p.value <= 0);
    } else if (stockFilter === "low") {
      filtered = allProducts.filter(p => p.value > 0 && p.value <= p.minStock);
    } else if (stockFilter === "ok") {
      filtered = allProducts.filter(p => p.value > p.minStock);
    }

    if (!filtered.length) {
      return `<p class="py-10 text-center text-sm text-slate-500">
        No hay productos en este estado.
      </p>`;
    }

    return stockBarChartSVG(filtered);
  }

  // ---------- Render principal ----------
  function renderReports() {
    const container = document.getElementById("reports-content");
    if (!container) return;

    // Si aún no hay productos cargados, mostrar mensaje de carga
    const products = getProducts();
    if (!products.length) {
      container.innerHTML = `
        <div class="report-card p-10 text-center">
          <p class="text-base font-semibold text-slate-700">Aún no hay productos para analizar</p>
          <p class="mt-1 text-sm text-slate-500">
            Agrega productos al inventario para ver los reportes y gráficos.
          </p>
        </div>
      `;
      return;
    }

    const data = computeReportData();
    const { kpis } = data;

    container.innerHTML = `
      <!-- Gráficos principales -->
      <section class="grid gap-5 lg:grid-cols-2">
        <article class="report-card p-5">
          <h3 class="report-card-title">Productos por categoría</h3>
          <p class="report-card-subtitle">Cantidad de productos registrados en cada categoría.</p>
          <div class="mt-4">
            ${barChartSVG(data.categoryData)}
          </div>
        </article>

        <article class="report-card p-5">
          <h3 class="report-card-title">Estado del stock</h3>
          <p class="report-card-subtitle">Distribución de productos según disponibilidad.</p>
          <div class="mt-4">
            ${donutChartSVG(data.stockSegments)}
          </div>
        </article>
      </section>

      <!-- Ventas últimos 7 días -->
      <section class="report-card p-5">
        <h3 class="report-card-title">Ventas de los últimos 7 días</h3>
        <p class="report-card-subtitle">Evolución diaria del total vendido.</p>
        <div class="mt-4">
          ${lineChartSVG(data.days)}
        </div>
      </section>

      <!-- Producto más vendido del mes -->
      <section class="report-card p-5">
        <h3 class="report-card-title">Productos más vendidos del mes</h3>
        <p class="report-card-subtitle">Top 5 por cantidad vendida en ${esc(data.monthLabel)}.</p>
        <div class="mt-4">
          ${hBarChartSVG(data.topSoldThisMonth, {
            color: "#10b981",
            chartKey: "topsold",
            valueFormatter: d => `${fmtNum(d.value, 2)} ${d.unit === "kg" ? "kg" : "un."}`
          })}
        </div>
      </section>

      <!-- Stock de todos los productos -->
      <section class="report-card p-5">
        <h3 class="report-card-title">Stock de todos los productos</h3>
        <p class="report-card-subtitle">
          Haz clic en un estado para ver solo esos productos.
          ${data.lowestStockProducts.some(p => p.value <= 0)
            ? `<strong class="text-red-600">Hay productos sin stock.</strong>`
            : ""}
        </p>
        <div class="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <button type="button" class="report-stock-filter ${stockFilter === "out" ? "is-active" : ""}"
                  data-stock-filter="out">
            <span class="inline-block h-3 w-3 rounded-sm" style="background:#ef4444"></span>
            <span>Sin stock</span>
            <span class="report-stock-filter-count">${data.lowestStockProducts.filter(p => p.value <= 0).length}</span>
          </button>
          <button type="button" class="report-stock-filter ${stockFilter === "low" ? "is-active" : ""}"
                  data-stock-filter="low">
            <span class="inline-block h-3 w-3 rounded-sm" style="background:#f59e0b"></span>
            <span>Bajo mínimo</span>
            <span class="report-stock-filter-count">${data.lowestStockProducts.filter(p => p.value > 0 && p.value <= p.minStock).length}</span>
          </button>
          <button type="button" class="report-stock-filter ${stockFilter === "ok" ? "is-active" : ""}"
                  data-stock-filter="ok">
            <span class="inline-block h-3 w-3 rounded-sm" style="background:#10b981"></span>
            <span>Sobre mínimo</span>
            <span class="report-stock-filter-count">${data.lowestStockProducts.filter(p => p.value > p.minStock).length}</span>
          </button>
        </div>
        <div class="mt-4">
          ${renderStockChartByFilter(data.lowestStockProducts)}
        </div>
      </section>

      <!-- Top productos + clientes con deuda -->
      <section class="grid gap-5 lg:grid-cols-2">
        <article class="report-card p-5">
          <h3 class="report-card-title">Top 5 productos por valor en stock</h3>
          <p class="report-card-subtitle">
            Productos con más dinero invertido en bodega (stock × costo unitario).
            ${data.topProductsTotal > 0
              ? `El total del inventario a costo es <strong>${fmtMoney(data.topProductsTotal)}</strong>.`
              : ""}
          </p>
          <div class="mt-4">
            ${hBarChartSVG(data.topProducts, {
              color: "#8b5cf6",
              chartKey: "top",
              showRanking: true,
              showPercent: true,
              total: data.topProductsTotal,
              subtitleFn: d => `${fmtNum(d.stock, 2)} ${d.unit} × ${fmtMoney(d.cost)} c/u`
            })}
          </div>
        </article>

        <article class="report-card p-5">
          <h3 class="report-card-title">Clientes con deuda</h3>
          <p class="report-card-subtitle">Saldos pendientes por cliente.</p>
          <div class="mt-4 max-h-64 overflow-auto">
            ${data.clientsWithDebt.length
              ? `<table class="report-table w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th class="pb-2 font-semibold">Cliente</th>
                      <th class="pb-2 font-semibold">Teléfono</th>
                      <th class="pb-2 text-right font-semibold">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${data.clientsWithDebt.map(c => `
                      <tr>
                        <td class="report-table-name py-2 font-medium">${esc(c.name)}</td>
                        <td class="report-table-phone py-2">${esc(c.phone)}</td>
                        <td class="report-table-debt py-2 text-right font-semibold">${fmtMoney(c.balance)}</td>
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

    // Evita duplicar listeners: si ya está enlazado, no volver a agregar
    if (container.dataset.reportsBound === "1") return;
    container.dataset.reportsBound = "1";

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
        const item = computeReportData().topProducts.find(p => p.label === label);
        const share = item && computeReportData().topProductsTotal > 0
          ? ((item.value / computeReportData().topProductsTotal) * 100).toFixed(1)
          : "0.0";
        html = `<strong>${esc(label)}</strong><br>${fmtMoney(value)} en stock (${share}% del total)`;
      } else if (chart === "topsold") {
        const item = computeReportData().topSoldThisMonth.find(p => p.label === label);
        const unit = item?.unit === "kg" ? "kg" : "un.";
        html = `<strong>${esc(label)}</strong><br>${fmtNum(value, 2)} ${unit} vendidos<br>${fmtMoney(item?.amount || 0)}`;
      } else if (chart === "lowstock") {
        const item = computeReportData().lowestStockProducts.find(p => p.label === label);
        const unit = item?.unit === "kg" ? "kg" : "un.";
        const status = value <= 0
          ? "Sin stock"
          : value <= (item?.minStock || 0)
            ? "Bajo mínimo"
            : "Sobre mínimo";
        html = `<strong>${esc(label)}</strong><br>${fmtNum(value, 2)} ${unit} disponibles<br>${status}`;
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
      // Filtro de estado de stock
      const filterBtn = event.target.closest("[data-stock-filter]");
      if (filterBtn) {
        const next = filterBtn.dataset.stockFilter;
        stockFilter = stockFilter === next ? null : next;
        renderReports();
        return;
      }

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
        const item = data.topProducts.find(p => p.label === label);
        const share = item && data.topProductsTotal > 0
          ? ((item.value / data.topProductsTotal) * 100).toFixed(1)
          : "0.0";
        title = `Producto: ${label}`;
        if (product) {
          rows = [
            { label: "Stock actual", value: `${fmtNum(product.stock, 2)} ${product.unit === "kg" ? "kg" : "un."}` },
            { label: "Costo unitario", value: fmtMoney(product.cost_price) },
            { label: "Precio venta", value: fmtMoney(product.sale_price) },
            { label: "Valor en stock (costo)", value: fmtMoney((Number(product.stock) || 0) * (Number(product.cost_price) || 0)) },
            { label: "Valor en stock (venta)", value: fmtMoney((Number(product.stock) || 0) * (Number(product.sale_price) || 0)) },
            { label: "Participación del inventario", value: `${share}%` }
          ];
        }
      } else if (chart === "topsold") {
        const item = data.topSoldThisMonth.find(p => p.label === label);
        const unit = item?.unit === "kg" ? "kg" : "un.";
        title = `Más vendido: ${label}`;
        rows = [
          { label: "Cantidad vendida en el mes", value: `${fmtNum(value, 2)} ${unit}` },
          { label: "Monto total vendido", value: fmtMoney(item?.amount || 0) },
          { label: "Mes analizado", value: data.monthLabel }
        ];
      } else if (chart === "lowstock") {
        const product = getProducts().find(p => p.name === label);
        const item = data.lowestStockProducts.find(p => p.label === label);
        const unit = item?.unit === "kg" ? "kg" : "un.";
        const status = value <= 0
          ? "Sin stock"
          : value <= (item?.minStock || 0)
            ? "Bajo mínimo"
            : "Sobre mínimo";
        title = `Stock: ${label}`;
        rows = [
          { label: "Stock actual", value: `${fmtNum(value, 2)} ${unit}` },
          { label: "Alerta de reposición", value: `${fmtNum(item?.minStock || 0, 2)} ${unit}` },
          { label: "Estado", value: status },
          { label: "Categoría", value: item?.category || "General" }
        ];
        if (product) {
          rows.push({ label: "Costo unitario", value: fmtMoney(product.cost_price) });
          rows.push({ label: "Precio venta", value: fmtMoney(product.sale_price) });
        }
      }

      renderDetailPanel(article, title, rows);
    });
  }

  // Expone la función para que app.js la invoque al mostrar la vista
  window.renderReports = renderReports;

  // Re-renderiza automáticamente cuando cambian los productos
  window.addEventListener("reports:refresh", () => {
    const view = document.getElementById("view-reportes");
    if (view && !view.classList.contains("hidden")) {
      renderReports();
    }
  });
})();
