
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("inventoryAPI", {
  getProducts: () => ipcRenderer.invoke("products:list"),

  createProduct: (product) =>
    ipcRenderer.invoke("products:create", product),

  updateProduct: (id, product) =>
    ipcRenderer.invoke("products:update", id, product),

  deleteProduct: (id) =>
    ipcRenderer.invoke("products:delete", id),

  createStockMovement: (movement) =>
    ipcRenderer.invoke("stock:create-movement", movement),

  getStockMovements: () =>
    ipcRenderer.invoke("stock:get-movements"),

  getDashboardStats: () =>
    ipcRenderer.invoke("dashboard:stats")
});
