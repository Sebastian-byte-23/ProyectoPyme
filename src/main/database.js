
const Database = require("better-sqlite3");
const path = require("path");
const { app } = require("electron");

let db;

function initializeDatabase() {
  const dbPath = path.join(app.getPath("userData"), "sistema_inventario.db");
  db = new Database(dbPath);

  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      barcode TEXT UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      unit TEXT NOT NULL DEFAULT 'unidad',
      cost_price REAL NOT NULL DEFAULT 0,
      sale_price REAL NOT NULL DEFAULT 0,
      stock REAL NOT NULL DEFAULT 0,
      min_stock REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total REAL NOT NULL,
      payment_method TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      subtotal REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id),
      movement_type TEXT NOT NULL,
      quantity REAL NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function validateProduct(data) {
  const product = {
    barcode: String(data.barcode || "").trim() || null,
    name: String(data.name || "").trim(),
    category: String(data.category || "General").trim() || "General",
    unit: data.unit === "kg" ? "kg" : "unidad",
    cost_price: Number(data.cost_price),
    sale_price: Number(data.sale_price),
    stock: Number(data.stock),
    min_stock: Number(data.min_stock)
  };

  if (!product.name) {
    throw new Error("El nombre del producto es obligatorio.");
  }

  for (const field of ["cost_price", "sale_price", "stock", "min_stock"]) {
    if (!Number.isFinite(product[field]) || product[field] < 0) {
      throw new Error("Los precios y cantidades deben ser válidos y no negativos.");
    }
  }

  return product;
}

function getProducts() {
  return db.prepare(`
    SELECT * FROM products
    ORDER BY name COLLATE NOCASE
  `).all();
}

function createProduct(data) {
  const product = validateProduct(data);

  const result = db.prepare(`
    INSERT INTO products (
      barcode, name, category, unit,
      cost_price, sale_price, stock, min_stock
    )
    VALUES (
      @barcode, @name, @category, @unit,
      @cost_price, @sale_price, @stock, @min_stock
    )
  `).run(product);

  return db.prepare("SELECT * FROM products WHERE id = ?")
    .get(result.lastInsertRowid);
}

function updateProduct(id, data) {
  const productId = Number(id);

  if (!Number.isInteger(productId) || productId <= 0) {
    throw new Error("Producto no válido.");
  }

  const product = validateProduct(data);

  const result = db.prepare(`
    UPDATE products SET
      barcode = @barcode,
      name = @name,
      category = @category,
      unit = @unit,
      cost_price = @cost_price,
      sale_price = @sale_price,
      stock = @stock,
      min_stock = @min_stock
    WHERE id = @id
  `).run({ ...product, id: productId });

  if (!result.changes) {
    throw new Error("No se encontró el producto.");
  }

  return db.prepare("SELECT * FROM products WHERE id = ?")
    .get(productId);
}

function deleteProduct(id) {
  const productId = Number(id);

  const result = db.prepare(
    "DELETE FROM products WHERE id = ?"
  ).run(productId);

  if (!result.changes) {
    throw new Error("No se encontró el producto.");
  }

  return { success: true };
}

function createStockMovement(data) {
  const productId = Number(data.product_id);
  const quantity = Number(data.quantity);
  const type = data.type;

  if (!Number.isInteger(productId) || productId <= 0) {
    throw new Error("Producto no válido.");
  }

  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error("La cantidad debe ser mayor a cero.");
  }

  if (!["entrada", "salida"].includes(type)) {
    throw new Error("Tipo de movimiento no válido.");
  }

  const movement = db.transaction(() => {
    const product = db.prepare(
      "SELECT * FROM products WHERE id = ?"
    ).get(productId);

    if (!product) {
      throw new Error("Producto no encontrado.");
    }

    const newStock = type === "entrada"
      ? product.stock + quantity
      : product.stock - quantity;

    if (newStock < 0) {
      throw new Error("No hay stock suficiente para realizar esta salida.");
    }

    db.prepare(
      "UPDATE products SET stock = ? WHERE id = ?"
    ).run(newStock, productId);

    db.prepare(`
      INSERT INTO stock_movements (
        product_id, movement_type, quantity, note
      )
      VALUES (?, ?, ?, ?)
    `).run(
      productId,
      type,
      quantity,
      String(data.note || "").trim()
    );

    return { ...product, stock: newStock };
  });

  return movement();
}

function getStockMovements() {
  return db.prepare(`
    SELECT
      m.id,
      m.movement_type,
      m.quantity,
      m.note,
      m.created_at,
      p.name AS product_name,
      p.unit
    FROM stock_movements m
    INNER JOIN products p ON p.id = m.product_id
    ORDER BY m.id DESC
  `).all();
}

function getDashboardStats() {
  return {
    products: db.prepare(
      "SELECT COUNT(*) AS total FROM products"
    ).get().total,

    lowStock: db.prepare(
      "SELECT COUNT(*) AS total FROM products WHERE stock <= min_stock"
    ).get().total,

    stockValue: db.prepare(
      "SELECT COALESCE(SUM(stock * cost_price), 0) AS total FROM products"
    ).get().total,

    todaySales: db.prepare(`
      SELECT COALESCE(SUM(total), 0) AS total
      FROM sales
      WHERE date(created_at, 'localtime') = date('now', 'localtime')
    `).get().total
  };
}

module.exports = {
  initializeDatabase,
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  createStockMovement,
  getStockMovements,
  getDashboardStats
};
