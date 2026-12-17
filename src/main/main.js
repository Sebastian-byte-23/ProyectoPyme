const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const {
  initializeDatabase,
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  createStockMovement,
  getStockMovements,
  getDashboardStats
} = require("./database");
let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#f8fafc",
    title: "Sistema_Inventario",
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
  initializeDatabase();

  ipcMain.handle("products:update", (_event, id, data) =>
    updateProduct(id, data)
  );

  ipcMain.handle("products:delete", (_event, id) =>
    deleteProduct(id)
  );

  ipcMain.handle("stock:create-movement", (_event, data) =>
    createStockMovement(data)
  );

  ipcMain.handle("stock:get-movements", () =>
    getStockMovements()
  );
  ipcMain.handle("products:list", () => getProducts());
  ipcMain.handle("products:create", (_event, product) => createProduct(product));
  ipcMain.handle("dashboard:stats", () => getDashboardStats());

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
