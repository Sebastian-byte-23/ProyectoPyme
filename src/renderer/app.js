
const $ = (selector) => document.querySelector(selector);

let products = [];
let editingProductId = null;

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
  element.textContent = message;
  element.classList.remove("hidden");

  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    element.classList.add("hidden");
  }, 3000);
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
      "name", "barcode", "category", "unit",
      "cost_price", "sale_price", "stock", "min_stock"
    ]) {
      if (form.elements[field]) {
        form.elements[field].value = product[field] ?? "";
      }
    }
  }

  modal.classList.remove("hidden");
  modal.classList.add("flex");

  if (form.elements.name) {
    form.elements.name.focus();
  }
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
  const query = $("#search-products").value
    .trim()
    .toLocaleLowerCase("es-CL");

  const filtered = products.filter(product => {
    return [
      product.name,
      product.barcode || "",
      product.category
    ].some(value =>
      value.toLocaleLowerCase("es-CL").includes(query)
    );
  });

  $("#products-count").textContent =
    `${filtered.length} ${filtered.length === 1 ? "producto" : "productos"}`;

  $("#products-table").innerHTML = filtered.length
    ? filtered.map(product => {
        const low = Number(product.stock) <= Number(product.min_stock);

        const quantity = Number(product.stock).toLocaleString(
          "es-CL",
          { maximumFractionDigits: 3 }
        );

        return `
          <tr class="transition hover:bg-slate-50">
            <td class="px-5 py-4">
              <p class="font-medium text-slate-800">
                ${escapeHtml(product.name)}
              </p>
              <p class="mt-0.5 text-xs text-slate-400">
                ID #${product.id}
              </p>
            </td>

            <td class="px-5 py-4 text-slate-500">
              ${escapeHtml(product.barcode || "—")}
            </td>

            <td class="px-5 py-4 text-slate-500">
              ${escapeHtml(product.category)}
            </td>

            <td class="px-5 py-4 font-medium">
              ${money(product.sale_price)}
            </td>

            <td class="px-5 py-4">
              ${quantity}
              <span class="text-xs text-slate-400">
                ${product.unit === "kg" ? "kg" : "un."}
              </span>
            </td>

            <td class="px-5 py-4">
              <span class="rounded-full px-2.5 py-1 text-xs font-medium ${
                low
                  ? "bg-amber-50 text-amber-700"
                  : "bg-emerald-50 text-emerald-700"
              }">
                ${low ? "Stock bajo" : "Disponible"}
              </span>
            </td>

            <td class="px-5 py-4">
              <div class="flex items-center gap-2">
                <button
                  data-action="edit"
                  data-id="${product.id}"
                  class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100"
                >
                  Editar
                </button>

                <button
                  data-action="delete"
                  data-id="${product.id}"
                  class="rounded-lg border border-red-100 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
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
        <td colspan="7" class="px-5 py-12 text-center text-slate-400">
          No hay productos para mostrar.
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
    const [loadedProducts, stats, movements] = await Promise.all([
      window.inventoryAPI.getProducts(),
      window.inventoryAPI.getDashboardStats(),
      window.inventoryAPI.getStockMovements()
    ]);

    products = loadedProducts;

    $("#stat-products").textContent = stats.products;
    $("#stat-low-stock").textContent = stats.lowStock;
    $("#stat-stock-value").textContent = money(stats.stockValue);
    $("#stat-sales").textContent = money(stats.todaySales);

    renderProducts();
    renderMovements(movements);

  } catch (error) {
    console.error(error);
    toast(error.message || "Error al cargar el inventario.");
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

  // Cerrar ventanas
  bind("#close-product-modal", "click", closeModal);
  bind("#cancel-product", "click", closeModal);

  bind("#open-movement-modal", "click", openMovementModal);
  bind("#close-movement-modal", "click", closeMovementModal);
  bind("#cancel-movement", "click", closeMovementModal);

  // Buscar productos
  bind("#search-products", "input", renderProducts);

  // Categorías: mostrar/ocultar input de nueva categoría
  bind("#toggle-new-category", "click", () => {
    const wrapper = $("#new-category-wrapper");
    const input = $("#new-category-input");
    if (!wrapper || !input) return;

    wrapper.classList.toggle("hidden");
    wrapper.classList.toggle("flex");

    if (!wrapper.classList.contains("hidden")) {
      input.value = "";
      input.focus();
    }
  });

  bind("#cancel-new-category", "click", () => {
    const wrapper = $("#new-category-wrapper");
    if (!wrapper) return;
    wrapper.classList.add("hidden");
    wrapper.classList.remove("flex");
  });

  bind("#save-new-category", "click", () => {
    const input = $("#new-category-input");
    const select = $("#product-category");
    const wrapper = $("#new-category-wrapper");

    if (!input || !select || !wrapper) return;

    const name = input.value.trim();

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
        toast(error.message || "No se pudo eliminar el producto.");
      }
    }
  });

  // Guardar o actualizar producto
  bind("#product-form", "submit", async event => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const product = Object.fromEntries(form.entries());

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
      toast(error.message || "No se pudo guardar el producto.");
    }
  });

  // Registrar entrada o salida
  bind("#movement-form", "submit", async event => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);

    const movement = {
      product_id: Number(form.get("product_id")),
      type: form.get("type"),
      quantity: Number(form.get("quantity")),
      note: form.get("note")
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
      toast(error.message || "No se pudo registrar el movimiento.");
    }
  });

  // Carga inicial
  refresh();
}

console.log("[app.js] Script cargado. readyState =", document.readyState);

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
