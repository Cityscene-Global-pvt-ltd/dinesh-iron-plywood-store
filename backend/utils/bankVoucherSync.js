import { v4 as uuidv4 } from "uuid";

const BANK_PAYMENT_MODES = new Set([
  "UPI",
  "BANK_TRANSFER",
  "CHEQUE",
  "ONLINE",
  "BANK",
  "CARD",
]);

export const CASH_ACCOUNT_KEY = "CASH";
const VALID_CHEQUE_STATUSES = new Set(["PENDING", "CLEARED", "BOUNCED"]);
const VALID_ENTITY_TYPES = new Set(["CUSTOMER", "SUPPLIER", "BILL", "PO", "NONE"]);

/**
 * Returns true if the given payment mode moves money through a bank account.
 */
export const isBankPaymentMode = (mode) =>
  BANK_PAYMENT_MODES.has(String(mode || "").trim().toUpperCase());

/**
 * Map module-specific payment modes (e.g., ONLINE, BANK, CARD) to accounting_vouchers.payment_mode ENUM.
 */
export const normalizeVoucherPaymentMode = (mode) => {
  const upper = String(mode || "").trim().toUpperCase();
  if (upper === "UPI" || upper === "ONLINE") return "UPI";
  if (upper === "CHEQUE") return "CHEQUE";
  if (upper === "BANK_TRANSFER" || upper === "BANK" || upper === "CARD") {
    return "BANK_TRANSFER";
  }
  return "CASH";
};

/**
 * Format a date input into YYYY-MM-DD for accounting_vouchers.voucher_date.
 */
export const toSqlDate = (dateInput) => {
  if (!dateInput) return new Date().toISOString().slice(0, 10);
  if (dateInput instanceof Date) return dateInput.toISOString().slice(0, 10);
  const str = String(dateInput).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString().slice(0, 10)
    : parsed.toISOString().slice(0, 10);
};

/**
 * Verify that a bank account is selected for non-cash modes when banks are configured in settings.
 */
export const assertBankIfConfigured = async (conn, paymentMode, bankName, amount = 1) => {
  if (!isBankPaymentMode(paymentMode) || Number(amount) <= 0) return;
  if (bankName && String(bankName).trim()) return;

  const [rows] = await conn.query(
    "SELECT `value` FROM settings WHERE `key` = 'bank_list'",
  );
  if (rows.length === 0) return;

  let banks = [];
  try {
    banks = JSON.parse(rows[0].value || "[]");
  } catch {
    banks = [];
  }
  if (Array.isArray(banks) && banks.length > 0) {
    throw new Error("BANK_ACCOUNT_REQUIRED: Please select a bank account for this payment method.");
  }
};

/**
 * Delete auto-synced accounting voucher(s) for a specific source record inside a transaction.
 */
export const deleteAutoBankVoucherTx = async (conn, sourceModule, sourceId) => {
  if (!sourceModule || !sourceId) return;
  await conn.query(
    `DELETE FROM accounting_vouchers WHERE source_module = ? AND source_id = ?`,
    [sourceModule, String(sourceId)],
  );
};

/**
 * Delete auto-synced accounting vouchers for multiple source IDs inside a transaction.
 */
export const deleteAutoBankVouchersByIdsTx = async (conn, sourceModule, sourceIds) => {
  if (!sourceModule || !Array.isArray(sourceIds) || sourceIds.length === 0) return;
  const strIds = sourceIds.map((id) => String(id));
  await conn.query(
    `DELETE FROM accounting_vouchers WHERE source_module = ? AND source_id IN (?)`,
    [sourceModule, strIds],
  );
};

/**
 * Upsert an auto-synced cash or bank entry in accounting_vouchers inside a transaction.
 * CASH entries are recorded under bank_name = 'CASH' (Cash in Hand).
 * CHEQUE entries start with cheque_status = 'PENDING' (unless explicitly cleared) and update Bank Balance only upon clearing.
 */
export const upsertAutoBankVoucherTx = async (
  conn,
  {
    sourceModule,
    sourceId,
    bankName,
    date,
    voucherType,
    transactionSide,
    amount,
    paymentMode,
    referenceNo,
    particulars,
    narration,
    userId,
    relatedEntityType = "NONE",
    relatedEntityId = null,
    chequeStatus = null,
    chequeDate = null,
    clearingDate = null,
    chequePartyBank = null,
  },
) => {
  await deleteAutoBankVoucherTx(conn, sourceModule, sourceId);

  const numericAmount = Number(amount) || 0;
  if (numericAmount <= 0) {
    return null;
  }

  const normalizedMode = normalizeVoucherPaymentMode(paymentMode);
  const cleanBank = String(bankName || "").trim();
  const isCash = normalizedMode === "CASH";

  if (!isCash && !cleanBank) {
    return null;
  }

  const targetAccount = isCash ? CASH_ACCOUNT_KEY : cleanBank.slice(0, 100);
  const voucherDate = toSqlDate(date);
  const voucherId = uuidv4();
  const rawModeUpper = String(paymentMode || "").trim().toUpperCase();
  const modeTag = rawModeUpper === "CARD" ? "[Card] " : "";
  const finalNarration = `${modeTag}${narration || ""}`.trim() || null;

  const entityType = VALID_ENTITY_TYPES.has(String(relatedEntityType || "").toUpperCase())
    ? String(relatedEntityType).toUpperCase()
    : "NONE";
  const entityId = entityType !== "NONE" && relatedEntityId ? String(relatedEntityId) : null;

  let finalChequeStatus = null;
  let finalChequeDate = null;
  let finalClearingDate = null;
  let finalChequePartyBank = null;

  if (normalizedMode === "CHEQUE") {
    const candidateStatus = String(chequeStatus || "PENDING").trim().toUpperCase();
    finalChequeStatus = VALID_CHEQUE_STATUSES.has(candidateStatus) ? candidateStatus : "PENDING";
    finalChequeDate = toSqlDate(chequeDate || voucherDate);
    finalClearingDate =
      finalChequeStatus === "CLEARED" ? toSqlDate(clearingDate || finalChequeDate) : null;
    finalChequePartyBank = chequePartyBank ? String(chequePartyBank).trim().slice(0, 100) : null;
  }

  await conn.query(
    `INSERT INTO accounting_vouchers (
      id, bank_name, voucher_date, voucher_type, transaction_side, amount,
      payment_mode, cheque_status, cheque_date, clearing_date, cheque_party_bank,
      reference_no, particulars, narration, created_by,
      related_entity_type, related_entity_id, status, source_module, source_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?)`,
    [
      voucherId,
      targetAccount,
      voucherDate,
      voucherType,
      transactionSide,
      numericAmount,
      normalizedMode,
      finalChequeStatus,
      finalChequeDate,
      finalClearingDate,
      finalChequePartyBank,
      referenceNo ? String(referenceNo).slice(0, 100) : isCash ? "CASH" : null,
      String(particulars || "Ledger Transaction").slice(0, 255),
      finalNarration,
      String(userId || "SYSTEM").slice(0, 50),
      entityType,
      entityId,
      sourceModule,
      String(sourceId),
    ],
  );

  return voucherId;
};
