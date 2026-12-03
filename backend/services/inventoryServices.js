import path from "path";
import xlsx from "xlsx";
import { v4 as uuidv4 } from "uuid";
import * as repo from "../repositories/inventoryRepo.js";
import { sanitizeResponse, toCamelCase } from "../utils/formatter.js";
import {
  processNewNotification,
  removeRelatedNotifications,
} from "../services/notificationServices.js";
import { emitGlobalUpdate } from "../socket.js";

export const getFormattedProducts = async (user) => {
  const canShowAll = user?.role === "SUPER_ADMIN";
  const products = await repo.fetchAllProductsDB(canShowAll);

  const camelData = toCamelCase(products);

  return sanitizeResponse(camelData, canShowAll);
};

export const createNewProduct = async (data, creator, user) => {
  const isSuperAdminAction = user.role === "SUPER_ADMIN";
  const id = uuidv4();

  const formattedData = {
    id,
    hsn: data.hsn.trim().toUpperCase(),
    name: data.name.toLowerCase().trim(),
    category: data.category || null,
    type: data.type || null,
    inventoryType: data.inventoryType,
    size: data.size || null,
    color: data.color || null,
    unit: data.unit || null,
    altUnit: data.altUnit || null,
    altUnitConversion: data.altUnitConversion || null,
    availableStock: data.availableStock || 0,
    minStockThreshold:
      data.minStockThreshold !== undefined && data.minStockThreshold !== null && data.minStockThreshold !== ""
        ? Number(data.minStockThreshold)
        : null,
    buyingPrice: data.buyingPrice ? Number(data.buyingPrice) : 0,
    sellingPrice: data.sellingPrice ? Number(data.sellingPrice) : 0,
    conversionRate: data.conversionRate || 1,
    creator,
  };

  await repo.insertProductDB(formattedData);

  emitGlobalUpdate(["Inventory"]);

  const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];

  if (!isSuperAdminAction && data.inventoryType === "PAKKA") {
    targets.push(
      { target_type: "ROLE", target_value: "ADMIN" },
      { target_type: "ROLE", target_value: "INVENTORY_MANAGER" },
    );
  }

  await processNewNotification(
    {
      type: "NEW_PRODUCT",
      title: "New Product Added",
      message: `Product '${formattedData.name}' (${formattedData.hsn}) added by ${user.name} (${user.role}). Opening Stock: ${formattedData.availableStock} ${formattedData.unit || ""}.`,
      reference_module: "inventory",
      reference_id: id,
    },
    targets,
  );

  return id;
};

export const modifyProduct = async (id, data, user) => {
  const canShowAll = user?.role === "SUPER_ADMIN";
  const oldData = await repo.getProductByIdDB(id, canShowAll);
  const oldProduct = toCamelCase(oldData);
  if (!oldProduct) throw new Error("PRODUCT_NOT_FOUND");

  const formattedData = {
    hsn: data.hsn.trim().toUpperCase(),
    name: data.name.toLowerCase().trim(),
    category: data.category || null,
    type: data.type || null,
    inventoryType: data.inventoryType,
    size: data.size || null,
    color: data.color || null,
    unit: data.unit || null,
    altUnit: data.altUnit || null,
    altUnitConversion: data.altUnitConversion || null,
    availableStock: data.availableStock !== undefined ? Number(data.availableStock) : 0,
    minStockThreshold:
      data.minStockThreshold !== undefined && data.minStockThreshold !== null && data.minStockThreshold !== ""
        ? Number(data.minStockThreshold)
        : null,
    buyingPrice: data.buyingPrice !== undefined && data.buyingPrice !== null ? Number(data.buyingPrice) : 0,
    sellingPrice: data.sellingPrice !== undefined && data.sellingPrice !== null ? Number(data.sellingPrice) : 0,
    conversionRate: data.conversionRate || 1,
  };

  await repo.updateProductDB(id, formattedData);

  emitGlobalUpdate(["Inventory"]);

  let changes = [];
  if (Number(oldProduct.buyingPrice) !== Number(formattedData.buyingPrice)) {
    changes.push(
      `Buying: ₹${oldProduct.buyingPrice} -> ₹${formattedData.buyingPrice}`,
    );
  }
  if (Number(oldProduct.sellingPrice) !== Number(formattedData.sellingPrice)) {
    changes.push(
      `Selling: ₹${oldProduct.sellingPrice} -> ₹${formattedData.sellingPrice}`,
    );
  }
  if (
    Number(oldProduct.availableStock) !== Number(formattedData.availableStock)
  ) {
    changes.push(
      `Stock: ${oldProduct.availableStock} -> ${formattedData.availableStock}`,
    );
  }
  if (oldProduct.hsn !== formattedData.hsn) {
    changes.push(`hsn: ${oldProduct.hsn} -> ${formattedData.hsn}`);
  }
  if (oldProduct.minStockThreshold !== formattedData.minStockThreshold) {
    changes.push(
      `Min Threshold: ${oldProduct.minStockThreshold ?? "Global"} -> ${formattedData.minStockThreshold ?? "Global"}`,
    );
  }
  if (changes.length > 0) {
    const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];

    if (!canShowAll && data.inventoryType === "PAKKA") {
      targets.push(
        { target_type: "ROLE", target_value: "ADMIN" },
        { target_type: "ROLE", target_value: "INVENTORY_MANAGER" },
      );
    }
    await processNewNotification(
      {
        type: "PRODUCT_UPDATED",
        title: "Product Info Modified",
        message: `${user.name} (${user.role}) updated '${oldProduct.name}'. Changes: ${changes.join(", ")}`,
        reference_module: "inventory",
        reference_id: id,
      },
      targets,
    );
  }
};

export const removeProduct = async (id, user) => {
  const canShowAll = user?.role === "SUPER_ADMIN";
  const oldData = await repo.getProductByIdDB(id, canShowAll);
  const productDetails = toCamelCase(oldData);
  if (!productDetails) {
    throw new Error("PRODUCT_NOT_FOUND");
  }
  const affectedRows = await repo.deleteProductDB(id);

  emitGlobalUpdate(["Inventory"]);

  if (affectedRows > 0) {
    await removeRelatedNotifications(id, "inventory");

    const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];

    if (!canShowAll && productDetails.inventoryType === "PAKKA") {
      targets.push(
        { target_type: "ROLE", target_value: "ADMIN" },
        { target_type: "ROLE", target_value: "INVENTORY_MANAGER" },
      );
    }

    await processNewNotification(
      {
        type: "PRODUCT_DELETED",
        title: "Product Removed from Inventory",
        message: `Product '${productDetails.name}' (hsn: ${productDetails.hsn}) was deleted by ${user.name} (${user.role}).`,
        reference_module: "inventory",
        reference_id: id,
      },
      targets,
    );
  }

  return affectedRows;
};

const normalizeHeaderKey = (k) =>
  String(k || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

const parseNum = (val, fallback = 0) => {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "number") return Number.isFinite(val) ? val : fallback;
  const cleaned = String(val).replace(/[₹$,\s]|rs\.?/gi, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
};

export const bulkImportInventory = async (file, user, defaultInventoryType = "PAKKA") => {
  if (!file || !file.buffer) {
    throw new Error("FILE_NOT_FOUND");
  }

  const ext = path.extname(file.originalname).toLowerCase();
  let rawData = [];

  if (ext === ".json") {
    rawData = JSON.parse(file.buffer.toString("utf8"));
  } else if ([".xlsx", ".xls", ".csv"].includes(ext)) {
    const workbook = xlsx.read(file.buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows2D = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    const headerAliases = new Set([
      "name",
      "productname",
      "itemname",
      "particulars",
      "description",
      "item",
      "product",
    ]);
    let headerRowIdx = 0;
    for (let i = 0; i < Math.min(rows2D.length, 15); i++) {
      const cells = (rows2D[i] || []).map(normalizeHeaderKey);
      if (cells.some((c) => headerAliases.has(c))) {
        headerRowIdx = i;
        break;
      }
    }
    rawData = xlsx.utils.sheet_to_json(sheet, { range: headerRowIdx, defval: "" });
  } else {
    throw new Error("UNSUPPORTED_FILE_FORMAT");
  }

  if (!rawData || rawData.length === 0) {
    throw new Error("EMPTY_FILE");
  }

  const fallbackPortal = ["PAKKA", "KACCHA"].includes(String(defaultInventoryType).toUpperCase())
    ? String(defaultInventoryType).toUpperCase()
    : "PAKKA";

  const formattedRows = [];
  for (const row of rawData) {
    const normalizedRow = {};
    for (const k of Object.keys(row)) {
      normalizedRow[normalizeHeaderKey(k)] = row[k];
    }

    const getAny = (...aliases) => {
      for (const alias of aliases) {
        const key = normalizeHeaderKey(alias);
        if (normalizedRow[key] !== undefined && normalizedRow[key] !== "") {
          return normalizedRow[key];
        }
      }
      return "";
    };

    const name = String(
      getAny("Name", "Product Name", "Item Name", "Particulars", "Description", "Product", "Item", "Item Description"),
    ).trim();
    if (!name) continue;

    const hsn = String(getAny("HSN", "HSN Code", "HSN/SAC", "Code")).trim().toUpperCase();
    const stock = parseNum(
      getAny("Stock", "Available Stock", "Qty", "Quantity", "Opening Stock", "Closing Stock", "Current Stock", "Bal Qty"),
      0,
    );
    const minThresholdRaw = getAny("min_stock_threshold", "low_stock_threshold", "Min Stock Threshold", "Low Stock Alert", "Low Stock Threshold", "Min Stock");
    const minThreshold = minThresholdRaw !== "" ? Math.max(0, Math.round(parseNum(minThresholdRaw, 0))) : null;
    const buyPrice = Math.max(
      0,
      parseNum(getAny("buying_price", "Buying Price", "Purchase Price", "Cost Price", "Cost", "Purchase Rate"), 0),
    );
    const sellPrice = Math.max(
      0,
      parseNum(getAny("selling_price", "Selling Price", "Sale Price", "Rate", "Price", "MRP", "Sales Price"), 0),
    );
    const conversionRateRaw = parseNum(getAny("conversion_rate", "Conversion Rate", "Conv Rate", "Conv"), 1);
    const conversionRate = conversionRateRaw > 0 ? conversionRateRaw : 1;
    const altUnit = String(getAny("alt_unit", "Alt Unit", "Alternate Unit", "Secondary Unit")).trim() || null;
    const altUnitConvRaw = getAny("alt_unit_conversion", "Alt Unit Conversion", "Alt Conversion");
    const altUnitConversion = altUnitConvRaw !== "" ? parseNum(altUnitConvRaw, null) : null;

    const invTypeRaw = String(getAny("inventory_type", "Inventory Type", "Portal")).trim().toUpperCase();
    const inventoryType = ["PAKKA", "KACCHA"].includes(invTypeRaw) ? invTypeRaw : fallbackPortal;

    formattedRows.push([
      uuidv4(),
      hsn,
      name.toLowerCase(),
      String(getAny("Category", "Cat", "Group")).trim() || null,
      String(getAny("Type", "Product Type", "Sub Category")).trim() || null,
      inventoryType,
      String(getAny("Unit", "UOM", "Base Unit", "Primary Unit")).trim() || "PCS",
      String(getAny("Size", "Dimension")).trim() || null,
      String(getAny("Color", "Colour", "Shade")).trim() || null,
      stock,
      minThreshold,
      buyPrice,
      sellPrice,
      conversionRate,
      user.id,
      altUnit,
      altUnitConversion,
    ]);
  }

  if (formattedRows.length === 0) {
    throw new Error("NO_VALID_ROWS");
  }

  const affectedRows = await repo.bulkInsertInventoryDB(formattedRows);

  emitGlobalUpdate(["Inventory"]);

  const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];

  await processNewNotification(
    {
      type: "BULK_IMPORT",
      title: "Bulk Inventory Import",
      message: `${user.name} (${user.role}) imported ${formattedRows.length} products via ${ext.toUpperCase()} file.`,
      reference_module: "inventory",
      reference_id: "BULK",
    },
    targets,
  );

  return affectedRows;
};
