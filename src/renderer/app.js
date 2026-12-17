
const $ = (selector) => document.querySelector(selector);

let products = [];
let editingProductId = null;
let currentPage = 1;
const PAGE_SIZE = 50;
let sortKey = "id";
let sortDir = "desc";

const CATEGORIES_KEY = "inventory.categories";
const DEFAULT_CATEGORIES = ["General", "Abarrotes", "Bebidas", "Lácteos", "Limpieza"];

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

function validateMovementForm(form) {
  const productId = form.elements.product_id?.value;
  const quantity = form.elements.quantity?.value;

  if (!productId) {
    toast("Debes seleccionar un producto.");
    form.elements.product_id?.focus();
    return false;
  }
  if (quantity === "" || Number(quantity) <= 0) {
    toast("La cantidad debe ser mayor a 0.");
    form.elements.quantity?.focus();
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
  editingProductId = null;
}

function openMovementModal() {
  if (products.length === 0) {
    toast("Primero debes registrar productos.");
    return;
  }

  const movementModal = $("#movement-modal");
  const select = $("#movement-product");

  if (!movementModal || !select) {
    console.error("[openMovementModal] No se encontró el modal o el select.");
    return;
  }

  select.innerHTML = `
    <option value="">Selecciona un producto</option>
    ${products.map(product => `
      <option value="${product.id}">
        ${escapeHtml(product.name)} (${product.unit === "kg" ? "kg" : "unidad"})
      </option>
    `).join("")}
  `;

  movementModal.classList.remove("hidden");
  movementModal.classList.add("flex");
}

function closeMovementModal() {
  const movementModal = $("#movement-modal");
  if (!movementModal) return;

  movementModal.classList.add("hidden");
  movementModal.classList.remove("flex");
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
        const aLow = Number(a.stock) <= Number(a.min_stock) ? 1 : 0;
        const bLow = Number(b.stock) <= Number(b.min_stock) ? 1 : 0;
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
        const low = Number(product.stock) <= Number(product.min_stock);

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
              <span class="rounded-full px-2.5 py-1 text-xs font-semibold ${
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

function renderMovements(movements) {
  const table = $("#movements-table");

  if (!movements.length) {
    table.innerHTML = `
      <tr>
        <td colspan="5" class="px-5 py-8 text-center text-slate-400">
          Todavía no hay movimientos registrados.
        </td>
      </tr>
    `;
    return;
  }

  table.innerHTML = movements.map(movement => {
    const isEntry = movement.movement_type === "entrada";

    const date = new Date(
      movement.created_at.replace(" ", "T") + "Z"
    );

    const formattedDate = Number.isNaN(date.getTime())
      ? movement.created_at
      : date.toLocaleString("es-CL");

    return `
      <tr class="hover:bg-slate-50">
        <td class="px-5 py-4 font-medium">
          ${escapeHtml(movement.product_name)}
        </td>

        <td class="px-5 py-4">
          <span class="rounded-full px-2.5 py-1 text-xs font-medium ${
            isEntry
              ? "bg-emerald-50 text-emerald-700"
              : "bg-red-50 text-red-700"
          }">
            ${isEntry ? "Entrada" : "Salida"}
          </span>
        </td>

        <td class="px-5 py-4 font-medium">
          ${Number(movement.quantity).toLocaleString("es-CL")}
          ${movement.unit === "kg" ? "kg" : "un."}
        </td>

        <td class="px-5 py-4 text-slate-500">
          ${escapeHtml(movement.note || "—")}
        </td>

        <td class="px-5 py-4 text-xs text-slate-500">
          ${escapeHtml(formattedDate)}
        </td>
      </tr>
    `;
  }).join("");
}

async function refresh() {
  try {
    if (!window.inventoryAPI) {
      console.error("[refresh] window.inventoryAPI no está disponible.");
      return;
    }

    const [loadedProducts, stats, movements] = await Promise.all([
      window.inventoryAPI.getProducts(),
      window.inventoryAPI.getDashboardStats(),
      window.inventoryAPI.getStockMovements()
    ]);

    console.log("[refresh] typeof loadedProducts:", typeof loadedProducts);
    console.log("[refresh] loadedProducts (JSON):", JSON.stringify(loadedProducts));
    console.log("[refresh] loadedProducts?.length:", loadedProducts?.length);
    console.log("[refresh] Stats:", stats);
    console.log("[refresh] Movimientos:", movements);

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

    if ($("#stat-products")) $("#stat-products").textContent = stats?.products ?? 0;
    if ($("#stat-low-stock")) $("#stat-low-stock").textContent = stats?.lowStock ?? 0;
    if ($("#stat-stock-value")) $("#stat-stock-value").textContent = money(stats?.stockValue ?? 0);
    if ($("#stat-sales")) $("#stat-sales").textContent = money(stats?.todaySales ?? 0);

    renderProducts();
    renderMovements(Array.isArray(movements) ? movements : []);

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

  // Borrar todos los productos
  bind("#delete-all-products", "click", async event => {
    if (!products.length) {
      toast("No hay productos para borrar.");
      return;
    }

    const confirmed = confirm(
      `¿Estás seguro de eliminar TODOS los productos (${products.length})? Esta acción no se puede deshacer.`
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

  bind("#open-movement-modal", "click", openMovementModal);
  bind("#close-movement-modal", "click", closeMovementModal);
  bind("#cancel-movement", "click", closeMovementModal);

  // Buscar productos (con debounce para no congelar la UI con muchos productos)
  let searchTimer = null;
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

    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentPage = 1;
      renderProducts();
    }, 200);
  });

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

  // Esc cierra el modal de producto
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      const modal = $("#product-modal");
      if (modal && !modal.classList.contains("hidden")) {
        closeModal();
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
      const confirmed = confirm(
        `¿Estás seguro de eliminar "${product.name}"?`
      );

      if (!confirmed) return;

      try {
        await window.inventoryAPI.deleteProduct(id);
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
        await window.inventoryAPI.updateProduct(
          editingProductId,
          product
        );

        toast("Producto actualizado correctamente.");
      } else {
        await window.inventoryAPI.createProduct(product);

        toast("Producto registrado correctamente.");
      }

      closeModal();
      await refresh();

    } catch (error) {
      console.error(error);
      toast(friendlyError(error));
    }
  });

  // Registrar entrada o salida
  bind("#movement-form", "submit", async event => {
    event.preventDefault();

    if (!validateMovementForm(event.currentTarget)) return;

    const form = new FormData(event.currentTarget);

    const movement = {
      product_id: Number(form.get("product_id")),
      type: form.get("type"),
      quantity: Number(form.get("quantity")),
      note: capitalizeWords(form.get("note"))
    };

    try {
      await window.inventoryAPI.createStockMovement(movement);

      event.currentTarget.reset();
      closeMovementModal();

      await refresh();

      toast(
        movement.type === "entrada"
          ? "Entrada registrada correctamente."
          : "Salida registrada correctamente."
      );

    } catch (error) {
      console.error(error);
      toast(friendlyError(error));
    }
  });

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
