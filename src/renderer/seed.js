// Script de prueba: inserta varios productos de ejemplo para probar la tabla.
// Uso: abrir la app y ejecutar en la consola del renderer:
//   await window.seedProducts()
// O bien, agregar ?seed=1 a la URL del renderer.

const SEED_PRODUCTS = [
  { name: "Arroz grado 1", barcode: "7801234000011", category: "Abarrotes", unit: "kg", cost_price: 1200, sale_price: 1690, stock: 25, min_stock: 5 },
  { name: "Fideos spaghetti", barcode: "7801234000028", category: "Abarrotes", unit: "unidad", cost_price: 850, sale_price: 1290, stock: 40, min_stock: 10 },
  { name: "Azúcar rubia", barcode: "7801234000035", category: "Abarrotes", unit: "kg", cost_price: 900, sale_price: 1350, stock: 3, min_stock: 5 },
  { name: "Aceite vegetal", barcode: "7801234000042", category: "Abarrotes", unit: "unidad", cost_price: 2100, sale_price: 2890, stock: 18, min_stock: 6 },
  { name: "Sal fina", barcode: "7801234000059", category: "Abarrotes", unit: "kg", cost_price: 400, sale_price: 690, stock: 12, min_stock: 4 },
  { name: "Coca-Cola 1.5L", barcode: "7801234000066", category: "Bebidas", unit: "unidad", cost_price: 1300, sale_price: 1990, stock: 30, min_stock: 8 },
  { name: "Agua mineral 500ml", barcode: "7801234000073", category: "Bebidas", unit: "unidad", cost_price: 350, sale_price: 590, stock: 60, min_stock: 12 },
  { name: "Jugo en polvo", barcode: "7801234000080", category: "Bebidas", unit: "unidad", cost_price: 450, sale_price: 790, stock: 2, min_stock: 6 },
  { name: "Cerveza lata", barcode: "7801234000097", category: "Bebidas", unit: "unidad", cost_price: 900, sale_price: 1490, stock: 24, min_stock: 10 },
  { name: "Leche entera 1L", barcode: "7801234000103", category: "Lácteos", unit: "unidad", cost_price: 950, sale_price: 1290, stock: 15, min_stock: 6 },
  { name: "Yogurt natural", barcode: "7801234000110", category: "Lácteos", unit: "unidad", cost_price: 600, sale_price: 890, stock: 4, min_stock: 5 },
  { name: "Queso gauda", barcode: "7801234000127", category: "Lácteos", unit: "kg", cost_price: 6500, sale_price: 8990, stock: 2.5, min_stock: 1 },
  { name: "Mantequilla", barcode: "7801234000134", category: "Lácteos", unit: "unidad", cost_price: 1800, sale_price: 2490, stock: 9, min_stock: 3 },
  { name: "Detergente líquido", barcode: "7801234000141", category: "Limpieza", unit: "unidad", cost_price: 3200, sale_price: 4290, stock: 7, min_stock: 3 },
  { name: "Cloro 1L", barcode: "7801234000158", category: "Limpieza", unit: "unidad", cost_price: 900, sale_price: 1390, stock: 1, min_stock: 4 },
  { name: "Papel higiénico x4", barcode: "7801234000165", category: "Limpieza", unit: "unidad", cost_price: 1500, sale_price: 2190, stock: 20, min_stock: 6 },
  { name: "Lavaloza", barcode: "7801234000172", category: "Limpieza", unit: "unidad", cost_price: 1100, sale_price: 1690, stock: 11, min_stock: 4 },
  { name: "Pan amasado", barcode: "7801234000189", category: "General", unit: "kg", cost_price: 1400, sale_price: 1990, stock: 6, min_stock: 2 },
  { name: "Huevos color x12", barcode: "7801234000196", category: "General", unit: "unidad", cost_price: 2400, sale_price: 3290, stock: 14, min_stock: 5 },
  { name: "Té en bolsitas", barcode: "7801234000202", category: "General", unit: "unidad", cost_price: 1300, sale_price: 1890, stock: 0, min_stock: 3 }
];

async function seedProducts() {
  if (!window.inventoryAPI) {
    console.error("[seed] window.inventoryAPI no está disponible.");
    return;
  }

  let created = 0;
  let skipped = 0;

  for (const product of SEED_PRODUCTS) {
    try {
      await window.inventoryAPI.createProduct(product);
      created++;
    } catch (error) {
      skipped++;
      console.warn(`[seed] Omitido "${product.name}":`, error?.message || error);
    }
  }

  console.log(`[seed] Productos creados: ${created}, omitidos: ${skipped}`);

  if (typeof refresh === "function") {
    await refresh();
  }

  return { created, skipped };
}

window.seedProducts = seedProducts;

// Auto-ejecución si la URL incluye ?seed=1
if (new URLSearchParams(window.location.search).get("seed") === "1") {
  window.addEventListener("load", () => {
    setTimeout(() => seedProducts(), 500);
  });
}
