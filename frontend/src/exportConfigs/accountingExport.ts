import { formatDate } from "@/utils/dateUtils";

interface AccountingVoucherRow {
  bankName?: string;
  voucherDate?: string;
  voucherType?: string;
  transactionSide?: string;
  customerName?: string;
  supplierName?: string;
  particulars?: string;
  referenceNo?: string;
  paymentMode?: string;
  chequeStatus?: string;
  chequeDate?: string;
  clearingDate?: string;
  chequePartyBank?: string;
  chequeRemarks?: string;
  invoiceNumber?: string;
  amount?: number | string;
  status?: string;
  narration?: string;
}

interface PartyLedgerEntry {
  date?: string;
  entryType?: string;
  ref?: string;
  particulars?: string;
  mode?: string;
  debit?: number;
  credit?: number;
  balance?: number;
}

const formatAccountLabel = (bankName?: string) => {
  if (!bankName || bankName === "CASH") return "Cash in Hand";
  if (bankName === "DIRECT_TO_SUPPLIER") return "Direct to Supplier";
  return bankName;
};

export const transformAccountingData = (vouchers: AccountingVoucherRow[]) => {
  return vouchers.map((v) => {
    const isCredit = v.transactionSide === "CREDIT";
    const isDirect =
      v.transactionSide === "DIRECT" || v.voucherType === "DIRECT_SETTLEMENT";

    return {
      Account: formatAccountLabel(v.bankName),
      Date: v.voucherDate ? formatDate(v.voucherDate) : "N/A",
      "Voucher Type": v.voucherType?.replace(/_/g, " ") || "N/A",
      Party: v.customerName || v.supplierName || "N/A",
      Particulars: v.particulars?.trim() || "N/A",
      "Reference No": v.referenceNo || "N/A",
      "Payment Mode": v.paymentMode?.replace(/_/g, " ") || "N/A",
      "Cheque Status":
        v.chequeStatus || (v.paymentMode === "CHEQUE" ? "PENDING" : "-"),
      "Deposit / Receipt (In)": isCredit ? Number(v.amount) : 0,
      "Withdrawal / Paid (Out)": !isCredit && !isDirect ? Number(v.amount) : 0,
      "Direct Settlement": isDirect ? Number(v.amount) : 0,
      Status: v.status || "APPROVED",
      Narration: v.narration || "N/A",
    };
  });
};

export const transformChequeRegisterData = (
  cheques: AccountingVoucherRow[],
) => {
  return cheques.map((c) => ({
    Date: c.voucherDate ? formatDate(c.voucherDate) : "N/A",
    "Cheque Date": c.chequeDate ? formatDate(c.chequeDate) : "N/A",
    Direction:
      c.transactionSide === "CREDIT" ? "Received (In)" : "Issued (Out)",
    Bank: formatAccountLabel(c.bankName),
    "Party / Bank":
      c.chequePartyBank || c.customerName || c.supplierName || "N/A",
    "Cheque No": c.referenceNo || "N/A",
    Particulars: c.particulars || "N/A",
    Amount: Number(c.amount) || 0,
    "Cheque Status": c.chequeStatus || "PENDING",
    "Clearing Date": c.clearingDate ? formatDate(c.clearingDate) : "-",
    Remarks: c.chequeRemarks || "-",
  }));
};

export const transformDirectSettlementData = (
  rows: AccountingVoucherRow[],
) => {
  return rows.map((r) => ({
    Date: r.voucherDate ? formatDate(r.voucherDate) : "N/A",
    "Invoice No": r.invoiceNumber || "N/A",
    Customer: r.customerName || "N/A",
    Supplier: r.supplierName || "N/A",
    "Payment Mode": r.paymentMode || "N/A",
    "Reference No": r.referenceNo || "N/A",
    Amount: Number(r.amount) || 0,
  }));
};

export const transformPartyLedgerData = (
  entries: PartyLedgerEntry[],
  openingBalance: number,
) => {
  const rows: Record<string, string | number>[] = [];
  if (openingBalance !== 0) {
    rows.push({
      Date: "-",
      Type: "OPENING BALANCE",
      Ref: "-",
      Particulars: "Opening Balance",
      Mode: "-",
      "Debit (Dr)": 0,
      "Credit (Cr)": 0,
      "Running Balance": openingBalance,
    });
  }
  for (const e of entries) {
    rows.push({
      Date: e.date ? formatDate(e.date) : "N/A",
      Type: String(e.entryType || "").replace(/_/g, " "),
      Ref: e.ref || "-",
      Particulars: e.particulars || "-",
      Mode: e.mode || "-",
      "Debit (Dr)": Number(e.debit) || 0,
      "Credit (Cr)": Number(e.credit) || 0,
      "Running Balance": Number(e.balance) || 0,
    });
  }
  return rows;
};
