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
        <g>
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="${color}" opacity="0.85">
            <title>${esc(d.label)}: ${fmtNum(d.value, 2)}</title>
          </rect>
          <text x="${x + barW / 2}" y="${padT + chartH + 16}" text-anchor="middle"
            font-size="10" fill="${labelColor}">${esc(label)}</text>
          <text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle"
            font-size="10" font-weight="600" fill="${labelColor}">${fmtNum(d.value, 0)}</text>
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
          transform="rotate(-90 ${cx} ${cy})">
          <title>${esc(seg.label)}: ${fmtNum(seg.value, 2)}</title>
        </circle>
      `;
      offset += dash;
      return el;
    }).join("");

    const legend = segments.map(seg => `
      <div class="flex items-center gap-2 text-xs">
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
      <circle cx="${c.x}" cy="${c.y}" r="4" fill="${color}">
        <title>${esc(c.label)}: ${fmtMoney(c.value)}</title>
      </circle>
      <text x="${c.x}" y="${padT + chartH + 16}" text-anchor="middle"
        font-size="10" fill="#64748b">${esc(c.label)}</text>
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
        <div class="mb-2">
          <div class="mb-1 flex items-center justify-between text-xs">
            <span class="truncate font-medium text-slate-700">${esc(d.label)}</span>
            <span class="ml-2 shrink-0 font-semibold text-slate-900">${fmtMoney(d.value)}</span>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div class="h-full rounded-full" style="width:${pct}%;background:${color}"></div>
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
  }

  // Expone la función para que app.js la invoque al mostrar la vista
  window.renderReports = renderReports;
})();
