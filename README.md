# Sistema_Inventario

Aplicación local de escritorio para Windows, construida con Electron, Node.js, SQLite y Tailwind CSS.

## Requisitos

- Windows 10/11 de 64 bits.
- Node.js LTS instalado (recomendado Node.js 22).
- npm incluido con Node.js.

## Instalación

1. Descomprime la carpeta `Sistema_Inventario`.
2. Abre esa carpeta en Visual Studio Code.
3. Abre la terminal integrada: `Terminal > New Terminal`.
4. Ejecuta:

```bash
npm install
```

5. Inicia el sistema:

```bash
npm run dev
```

La primera instalación puede tardar porque descarga Electron y compila el módulo nativo de SQLite.

Para abrirlo sin el modo de desarrollo:

```bash
npm start
```

## Base de datos

SQLite crea automáticamente `sistema_inventario.db` dentro de la carpeta de datos de usuario de Electron. No se guarda dentro de la carpeta del código, por lo que reinstalar o actualizar el programa no debería borrar los datos.

En Windows, la ubicación suele estar bajo `%APPDATA%` dentro de la carpeta `Sistema_Inventario`.

## Estado de esta primera versión

- Ventana de escritorio local.
- Base de datos SQLite inicializada automáticamente.
- Registro de productos.
- Productos por unidad o kilogramo.
- Búsqueda por nombre, código de barras o categoría.
- Indicador de stock bajo.
- Resumen de productos y valorización del inventario.

## Próximas etapas

1. Punto de venta y descuento automático de stock.
2. Clientes, fiados y abonos.
3. Apertura, movimientos y cierre de caja.
4. Reportes exportables y calendario de obligaciones F29.
5. Empaquetado como instalador `.exe` y copias de seguridad.
