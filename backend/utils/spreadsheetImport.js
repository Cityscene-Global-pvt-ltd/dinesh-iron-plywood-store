import path from "path";
import xlsx from "xlsx";

/**
 * Normalize a spreadsheet header string for alias matching.
 */
export const normalizeHeaderKey = (k) =>
  String(k || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

/**
 * Parse a currency/numeric cell value safely.
 */
export const parseNum = (val, fallback = 0) => {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "number") return Number.isFinite(val) ? val : fallback;
  const cleaned = String(val).replace(/[₹$,\s]|rs\.?/gi, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
};

/**
 * Parse an uploaded .xlsx, .xls, .csv, or .json file into normalized row accessors.
 */
export const parseUploadedSpreadsheet = (file, headerAliases = ["name"]) => {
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
    const aliasSet = new Set(headerAliases.map(normalizeHeaderKey));

    let headerRowIdx = 0;
    for (let i = 0; i < Math.min(rows2D.length, 15); i++) {
      const cells = (rows2D[i] || []).map(normalizeHeaderKey);
      if (cells.some((c) => aliasSet.has(c))) {
        headerRowIdx = i;
        break;
      }
    }
    rawData = xlsx.utils.sheet_to_json(sheet, {
      range: headerRowIdx,
      defval: "",
    });
  } else {
    throw new Error("UNSUPPORTED_FILE_FORMAT");
  }

  if (!Array.isArray(rawData) || rawData.length === 0) {
    throw new Error("EMPTY_FILE");
  }

  const rows = rawData.map((row) => {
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

    return { raw: row, getAny };
  });

  return { ext, rows };
};
