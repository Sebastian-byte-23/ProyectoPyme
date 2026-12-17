// Script de prueba: genera automáticamente varios productos de ejemplo
// combinando nombres base, categorías, unidades y valores aleatorios.
//
// Uso:
//   - Consola del renderer: await window.seedProducts(50)
//   - URL: agregar ?seed=1 (genera 40) o ?seed=80 (genera 80)

const SEED_BASE_NAMES = [
  "Arroz", "Fideos", "Azúcar", "Aceite", "Sal", "Harina", "Lentejas",
  "Porotos", "Avena", "Café", "Té", "Galletas", "Chocolate", "Caramelos",
  "Coca-Cola", "Agua mineral", "Jugo", "Cerveza", "Vino", "Bebida",
  "Leche", "Yogurt", "Queso", "Mantequilla", "Crema", "Manjar",
  "Detergente", "Cloro", "Papel higiénico", "Lavaloza", "Jabón",
  "Shampoo", "Pasta dental", "Toalla", "Pan", "Huevos", "Atún",
  "Salsa de tomate", "Mayonesa", "Ketchup", "Mostaza"
];

const SEED_VARIANTS = [
  "", " grado 1", " grado 2", " premium", " light", " familiar",
  " x2", " x3", " x6", " 500ml", " 1L", " 1.5L", " 2L", " 250g", " 1kg"
];

const SEED_CATEGORIES = [
  "General", "Abarrotes", "Bebidas", "Lácteos", "Limpieza", "Snacks"
];

// Generador pseudoaleatorio con semilla (mulberry32) para resultados reproducibles
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function randInt(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function generateSeedProducts(count = 40, seed = 12345) {
  const rng = makeRng(seed);
  const usedNames = new Set();
  const usedBarcodes = new Set();
  const products = [];

  let attempts = 0;
  const maxAttempts = count * 20;

  while (products.length < count && attempts < maxAttempts) {
    attempts++;

    const base = pick(rng, SEED_BASE_NAMES);
    const variant = pick(rng, SEED_VARIANTS);
    const name = `${base}${variant}`;

    if (usedNames.has(name.toLowerCase())) continue;

    const category = pick(rng, SEED_CATEGORIES);
    const unit = rng() < 0.25 ? "kg" : "unidad";

    const cost = randInt(rng, 300, 8000);
    const marginPct = randInt(rng, 15, 60);
    const sale = Math.round(cost * (1 + marginPct / 100));

    const minStock = randInt(rng, 2, 12);
    // 20% de probabilidad de quedar con stock bajo
    const stock = rng() < 0.2
      ? randInt(rng, 0, minStock)
      : randInt(rng, minStock + 1, minStock + 40);

    // Código de barras único tipo EAN-13 simulado
    let barcode;
    do {
      barcode = "780" + String(randInt(rng, 1000000000, 9999999999));
    } while (usedBarcodes.has(barcode));

    usedNames.add(name.toLowerCase());
    usedBarcodes.add(barcode);

    products.push({
      name,
      barcode,
      category,
      unit,
      cost_price: cost,
      sale_price: sale,
      stock,
      min_stock: minStock
    });
  }

  return products;
}

async function seedProducts(count = 40, seed = 12345) {
  if (!window.inventoryAPI) {
    console.error("[seed] window.inventoryAPI no está disponible.");
    return;
  }

  const generated = generateSeedProducts(count, seed);

  let created = 0;
  let skipped = 0;

  for (const product of generated) {
    try {
      await window.inventoryAPI.createProduct(product);
      created++;
    } catch (error) {
      skipped++;
      console.warn(`[seed] Omitido "${product.name}":`, error?.message || error);
    }
  }

  console.log(`[seed] Productos creados: ${created}, omitidos: ${skipped}`);

  if (created === 0 && skipped > 0) {
    console.error(
      "[seed] Ningún producto se pudo crear. Revisa los errores de arriba. " +
      "Probablemente el backend (createProduct) está fallando."
    );
  }

  if (typeof refresh === "function") {
    await refresh();
  }

  return { created, skipped };
}

window.seedProducts = seedProducts;
window.generateSeedProducts = generateSeedProducts;

// Auto-ejecución si la URL incluye ?seed=N (o ?seed=1 por defecto)
const seedParam = new URLSearchParams(window.location.search).get("seed");
if (seedParam !== null) {
  const count = Number(seedParam) > 1 ? Number(seedParam) : 40;
  window.addEventListener("load", () => {
    setTimeout(() => seedProducts(count), 500);
  });
}
