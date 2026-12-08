import { Product } from "@/types/inventory";

export const transformInventoryData = (products: Product[]) => {
  return products.map((p) => ({
    Name: p.name,
    Category: p.category,
    Trade: p.trade || p.type || "",
    Model: p.model || "",
    Code: p.code || "",
    Company: p.company || "",
    "Expiry Date": p.expiryDate || "",
    Unit: p.unit,
    "Alt Unit": p.altUnit || "",
    "Alt Unit Conversion": p.altUnitConversion || "",
    Size: p.size,
    Color: p.color,
    Stock: p.availableStock,
    "Min Stock Threshold": p.minStockThreshold ?? "",
    "Buying Price": p.buyingPrice,
    "Selling Price": p.sellingPrice,
    "Conversion Rate": p.conversionRate,
    HSN: p.hsn,
  }));
};

export const excelTemplate = [
  {
    name: "PLY",
    category: "PLYWOOD",
    trade: "PLY",
    model: "NL005",
    code: "AP+",
    company: "NIDOR",
    expiry_date: "23-02-2027",
    unit: "PCS",
    alt_unit: "BUNDLE",
    alt_unit_conversion: 6,
    size: "",
    color: "",
    stock: 60,
    min_stock_threshold: 30,
    buying_price: 2700,
    selling_price: 3000,
    conversion_rate: 1,
    hsn: "",
  },
];
