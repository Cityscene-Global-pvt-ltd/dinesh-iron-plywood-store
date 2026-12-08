import { v4 as uuidv4 } from "uuid";
import * as repo from "../repositories/accountingRepo.js";
import {
  processNewNotification,
  removeRelatedNotifications,
} from "../services/notificationServices.js";
import { toCamelCase } from "../utils/formatter.js";
import { emitGlobalUpdate } from "../socket.js";
import { CASH_ACCOUNT_KEY, toSqlDate } from "../utils/bankVoucherSync.js";

const normalizeVoucherInput = (data) => {
  const mode = String(data.paymentMode || "CASH").trim().toUpperCase();
  const isCash = mode === "CASH";
  const bankName = isCash ? CASH_ACCOUNT_KEY : String(data.bankName || "").trim();

  if (!isCash && !bankName) {
    throw new Error("Bank Account selection is mandatory for non-cash vouchers");
  }

  let chequeStatus = null;
  let chequeDate = null;
  let clearingDate = null;
  let chequePartyBank = null;

  if (mode === "CHEQUE") {
    const rawStatus = String(data.chequeStatus || "PENDING").trim().toUpperCase();
    chequeStatus = ["PENDING", "CLEARED", "BOUNCED"].includes(rawStatus)
      ? rawStatus
      : "PENDING";
    chequeDate = toSqlDate(data.chequeDate || data.date);
    clearingDate =
      chequeStatus === "CLEARED" ? toSqlDate(data.clearingDate || chequeDate) : null;
    chequePartyBank = data.chequePartyBank
      ? String(data.chequePartyBank).trim()
      : null;
  }

  return {
    mode,
    bankName,
    chequeStatus,
    chequeDate,
    clearingDate,
    chequePartyBank,
  };
};

export const getVouchers = async () => {
  const vouchers = await repo.fetchAllVouchers();
  return toCamelCase(vouchers);
};

export const getDirectSettlements = async () => {
  const rows = await repo.fetchDirectSettlementsDB();
  return toCamelCase(rows);
};

export const getAccountingOverview = async () => {
  const [settings, aggregates] = await Promise.all([
    repo.fetchAccountingSettingsDB(),
    repo.getAccountingPositionAggregatesDB(),
  ]);

  const flowMap = new Map();
  for (const row of aggregates.accountFlows) {
    flowMap.set(row.account_name, {
      clearedCredits: Number(row.cleared_credits) || 0,
      clearedDebits: Number(row.cleared_debits) || 0,
      pendingChequesIn: Number(row.pending_cheques_in) || 0,
      pendingChequesOut: Number(row.pending_cheques_out) || 0,
      pendingChequesInCount: Number(row.pending_cheques_in_count) || 0,
      pendingChequesOutCount: Number(row.pending_cheques_out_count) || 0,
      bouncedChequesTotal: Number(row.bounced_cheques_total) || 0,
    });
  }

  const cashFlow = flowMap.get(CASH_ACCOUNT_KEY) || {
    clearedCredits: 0,
    clearedDebits: 0,
    pendingChequesIn: 0,
    pendingChequesOut: 0,
    pendingChequesInCount: 0,
    pendingChequesOutCount: 0,
    bouncedChequesTotal: 0,
  };

  const cashBalance =
    Math.round(
      (settings.cashOpeningBalance +
        cashFlow.clearedCredits -
        cashFlow.clearedDebits) *
        100,
    ) / 100;

  const bankNames = new Set(settings.bankList);
  for (const key of flowMap.keys()) {
    if (key !== CASH_ACCOUNT_KEY && key !== "DIRECT_TO_SUPPLIER") {
      bankNames.add(key);
    }
  }
  for (const key of Object.keys(settings.bankOpeningBalances || {})) {
    if (key && key !== CASH_ACCOUNT_KEY) {
      bankNames.add(key);
    }
  }

  let totalBankBalance = 0;
  let pendingChequesInTotal = cashFlow.pendingChequesIn;
  let pendingChequesOutTotal = cashFlow.pendingChequesOut;
  let pendingChequesInCount = cashFlow.pendingChequesInCount;
  let pendingChequesOutCount = cashFlow.pendingChequesOutCount;

  const bankAccounts = Array.from(bankNames).map((name) => {
    const opening = Number(settings.bankOpeningBalances?.[name]) || 0;
    const flow = flowMap.get(name) || {
      clearedCredits: 0,
      clearedDebits: 0,
      pendingChequesIn: 0,
      pendingChequesOut: 0,
      pendingChequesInCount: 0,
      pendingChequesOutCount: 0,
      bouncedChequesTotal: 0,
    };
    const currentBalance =
      Math.round((opening + flow.clearedCredits - flow.clearedDebits) * 100) /
      100;

    totalBankBalance += currentBalance;
    pendingChequesInTotal += flow.pendingChequesIn;
    pendingChequesOutTotal += flow.pendingChequesOut;
    pendingChequesInCount += flow.pendingChequesInCount;
    pendingChequesOutCount += flow.pendingChequesOutCount;

    return {
      accountName: name,
      openingBalance: opening,
      totalIn: flow.clearedCredits,
      totalOut: flow.clearedDebits,
      pendingChequesIn: flow.pendingChequesIn,
      pendingChequesOut: flow.pendingChequesOut,
      currentBalance,
    };
  });

  totalBankBalance = Math.round(totalBankBalance * 100) / 100;
  const totalReceivables = Math.round(aggregates.totalReceivables * 100) / 100;
  const totalPayables = Math.round(aggregates.totalPayables * 100) / 100;
  const netLiquidBalance = Math.round((cashBalance + totalBankBalance) * 100) / 100;
  const netBusinessPosition =
    Math.round(
      (netLiquidBalance +
        totalReceivables +
        pendingChequesInTotal -
        totalPayables -
        pendingChequesOutTotal) *
        100,
    ) / 100;

  return {
    cashInHand: {
      accountName: CASH_ACCOUNT_KEY,
      label: "Cash in Hand",
      openingBalance: settings.cashOpeningBalance,
      totalIn: cashFlow.clearedCredits,
      totalOut: cashFlow.clearedDebits,
      currentBalance: cashBalance,
    },
    bankAccounts,
    totalBankBalance,
    netLiquidBalance,
    pendingCheques: {
      inAmount: Math.round(pendingChequesInTotal * 100) / 100,
      inCount: pendingChequesInCount,
      outAmount: Math.round(pendingChequesOutTotal * 100) / 100,
      outCount: pendingChequesOutCount,
    },
    totalReceivables,
    totalPayables,
    directSettlementsTotal:
      Math.round(aggregates.directSettlementsTotal * 100) / 100,
    netBusinessPosition,
    pendingApprovalCount: aggregates.pendingApprovalCount,
  };
};

export const getPartyLedger = async (entityType, entityId) => {
  const type = String(entityType || "").trim().toUpperCase();
  if (!entityId || !["CUSTOMER", "SUPPLIER"].includes(type)) {
    throw new Error("INVALID_PARTY_QUERY");
  }

  if (type === "CUSTOMER") {
    const raw = await repo.getCustomerLedgerDataDB(entityId);
    if (!raw) throw new Error("PARTY_NOT_FOUND");

    const openingBalance = Number(raw.entity.opening_balance) || 0;
    const entries = [];

    for (const s of raw.sales) {
      const netSale =
        Math.round(
          ((Number(s.total_amount) || 0) - (Number(s.discount) || 0)) * 100,
        ) / 100;
      entries.push({
        id: `sale-${s.id}`,
        date: toSqlDate(s.sale_date || s.created_at),
        sortTs: new Date(s.sale_date || s.created_at).getTime(),
        entryType: "SALE",
        ref: s.invoice_number,
        particulars: `Sales Invoice ${s.invoice_number}`,
        mode: "-",
        debit: netSale,
        credit: 0,
        status: s.payment_status,
      });
    }

    for (const p of raw.payments) {
      const isBounced = p.cheque_status === "BOUNCED";
      const isDirect = p.recipient_type === "SUPPLIER";
      entries.push({
        id: `sp-${p.id}`,
        date: toSqlDate(p.payment_date || p.created_at),
        sortTs: new Date(p.payment_date || p.created_at).getTime(),
        entryType: isDirect ? "DIRECT_TO_SUPPLIER" : "RECEIPT",
        ref: p.reference_number || p.invoice_number,
        particulars: isDirect
          ? `Direct Paid to ${p.supplier_name || "Supplier"} (${p.invoice_number})`
          : `Payment for ${p.invoice_number} (${p.bank_name || "Cash in Hand"})`,
        mode: p.payment_mode,
        debit: 0,
        credit: isBounced ? 0 : Number(p.amount) || 0,
        status: p.cheque_status || "CLEARED",
        isBounced,
      });
    }

    for (const r of raw.returns) {
      entries.push({
        id: `ret-${r.id}`,
        date: toSqlDate(r.return_date || r.created_at),
        sortTs: new Date(r.return_date || r.created_at).getTime(),
        entryType: "RETURN",
        ref: r.return_number,
        particulars: `Sales Return ${r.return_number}`,
        mode: "-",
        debit: 0,
        credit: Number(r.net_refund) || Number(r.total_amount) || 0,
        status: "APPROVED",
      });
    }

    for (const v of raw.manualVouchers) {
      const amt = Number(v.amount) || 0;
      const isBounced = v.payment_mode === "CHEQUE" && v.cheque_status === "BOUNCED";
      entries.push({
        id: `vch-${v.id}`,
        date: toSqlDate(v.voucher_date || v.created_at),
        sortTs: new Date(v.voucher_date || v.created_at).getTime(),
        entryType: v.voucher_type,
        ref: v.reference_no || v.particulars,
        particulars: v.particulars,
        mode: v.payment_mode,
        debit: !isBounced && v.transaction_side === "DEBIT" ? amt : 0,
        credit: !isBounced && v.transaction_side === "CREDIT" ? amt : 0,
        status: v.cheque_status || "APPROVED",
        isBounced,
      });
    }

    entries.sort((a, b) => a.sortTs - b.sortTs);
    let running = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;
    const ledger = entries.map((e) => {
      running = Math.round((running + e.debit - e.credit) * 100) / 100;
      totalDebit += e.debit;
      totalCredit += e.credit;
      return { ...e, balance: running };
    });

    return {
      entityType: "CUSTOMER",
      entity: toCamelCase(raw.entity),
      openingBalance,
      totalDebit: Math.round(totalDebit * 100) / 100,
      totalCredit: Math.round(totalCredit * 100) / 100,
      closingBalance: Math.round(running * 100) / 100,
      entries: ledger,
    };
  }

  const raw = await repo.getSupplierLedgerDataDB(entityId);
  if (!raw) throw new Error("PARTY_NOT_FOUND");

  const openingBalance = Number(raw.entity.opening_balance) || 0;
  const entries = [];

  for (const b of raw.bills) {
    entries.push({
      id: `bill-${b.id}`,
      date: toSqlDate(b.bill_date || b.created_at),
      sortTs: new Date(b.bill_date || b.created_at).getTime(),
      entryType: "PURCHASE_BILL",
      ref: b.bill_number,
      particulars: `Purchase Bill ${b.bill_number}`,
      mode: "-",
      debit: 0,
      credit: Number(b.total_amount) || 0,
      status: Number(b.balance_amount) <= 0 ? "PAID" : "PENDING",
    });
  }

  for (const p of raw.payments) {
    const isBounced = p.cheque_status === "BOUNCED";
    entries.push({
      id: `suppay-${p.id}`,
      date: toSqlDate(p.payment_date || p.created_at),
      sortTs: new Date(p.payment_date || p.created_at).getTime(),
      entryType: "SUPPLIER_PAYMENT",
      ref: p.reference_number || p.bill_number || "Payment",
      particulars: `Paid for ${p.bill_number ? `Bill ${p.bill_number}` : "Account"} (${p.bank_name || (p.method === "CASH" ? "Cash in Hand" : "Account")})`,
      mode: p.method || "CASH",
      debit: isBounced ? 0 : Number(p.amount) || 0,
      credit: 0,
      status: p.cheque_status || "CLEARED",
      isBounced,
    });
  }

  for (const ds of raw.directSettlements) {
    const isBounced = ds.cheque_status === "BOUNCED";
    entries.push({
      id: ds.id,
      date: toSqlDate(ds.settlement_date || ds.created_at),
      sortTs: new Date(ds.settlement_date || ds.created_at).getTime(),
      entryType: "DIRECT_SALE",
      ref: ds.invoice_number,
      particulars: `Direct Customer Payment: ${ds.customer_name} (${ds.invoice_number})`,
      mode: ds.payment_mode || "DIRECT",
      debit: isBounced ? 0 : Number(ds.amount) || 0,
      credit: 0,
      status: ds.cheque_status || "CLEARED",
      isBounced,
    });
  }

  for (const v of raw.manualVouchers) {
    const amt = Number(v.amount) || 0;
    const isBounced = v.payment_mode === "CHEQUE" && v.cheque_status === "BOUNCED";
    entries.push({
      id: `vch-${v.id}`,
      date: toSqlDate(v.voucher_date || v.created_at),
      sortTs: new Date(v.voucher_date || v.created_at).getTime(),
      entryType: v.voucher_type,
      ref: v.reference_no || v.particulars,
      particulars: v.particulars,
      mode: v.payment_mode,
      debit: !isBounced && v.transaction_side === "DEBIT" ? amt : 0,
      credit: !isBounced && v.transaction_side === "CREDIT" ? amt : 0,
      status: v.cheque_status || "APPROVED",
      isBounced,
    });
  }

  entries.sort((a, b) => a.sortTs - b.sortTs);
  let running = openingBalance;
  let totalDebit = 0;
  let totalCredit = 0;
  const ledger = entries.map((e) => {
    running = Math.round((running + e.credit - e.debit) * 100) / 100;
    totalDebit += e.debit;
    totalCredit += e.credit;
    return { ...e, balance: running };
  });

  return {
    entityType: "SUPPLIER",
    entity: toCamelCase(raw.entity),
    openingBalance,
    totalDebit: Math.round(totalDebit * 100) / 100,
    totalCredit: Math.round(totalCredit * 100) / 100,
    closingBalance: Math.round(running * 100) / 100,
    entries: ledger,
  };
};

export const createVoucher = async (data, user) => {
  const status = user.role === "SUPER_ADMIN" ? "APPROVED" : "PENDING";
  const approvedBy = user.role === "SUPER_ADMIN" ? user.id : null;

  if (data.voucherType === "CONTRA" && data.fromAccount && data.toAccount) {
    const fromAcc = String(data.fromAccount).trim();
    const toAcc = String(data.toAccount).trim();
    if (!fromAcc || !toAcc || fromAcc === toAcc) {
      throw new Error("From Account and To Account must be different for Contra entries");
    }

    const contraPairId = uuidv4();
    const debitId = uuidv4();
    const creditId = uuidv4();
    const fromLabel = fromAcc === CASH_ACCOUNT_KEY ? "Cash in Hand" : fromAcc;
    const toLabel = toAcc === CASH_ACCOUNT_KEY ? "Cash in Hand" : toAcc;
    const baseMode =
      fromAcc === CASH_ACCOUNT_KEY || toAcc === CASH_ACCOUNT_KEY
        ? data.paymentMode || "CASH"
        : data.paymentMode || "BANK_TRANSFER";

    const debitLeg = {
      id: debitId,
      bankName: fromAcc,
      date: data.date,
      voucherType: "CONTRA",
      transactionSide: "DEBIT",
      amount: data.amount,
      paymentMode: fromAcc === CASH_ACCOUNT_KEY ? "CASH" : baseMode,
      referenceNo: data.referenceNo || "CONTRA",
      particulars: data.particulars || `Transfer to ${toLabel}`,
      narration: data.narration || `Contra: ${fromLabel} -> ${toLabel}`,
      userId: user.id,
      relatedEntityType: "NONE",
      relatedEntityId: null,
      status,
      approvedBy,
      contraPairId,
    };

    const creditLeg = {
      id: creditId,
      bankName: toAcc,
      date: data.date,
      voucherType: "CONTRA",
      transactionSide: "CREDIT",
      amount: data.amount,
      paymentMode: toAcc === CASH_ACCOUNT_KEY ? "CASH" : baseMode,
      referenceNo: data.referenceNo || "CONTRA",
      particulars: data.particulars || `Transfer from ${fromLabel}`,
      narration: data.narration || `Contra: ${fromLabel} -> ${toLabel}`,
      userId: user.id,
      relatedEntityType: "NONE",
      relatedEntityId: null,
      status,
      approvedBy,
      contraPairId,
    };

    await repo.insertContraPairTx(debitLeg, creditLeg);
    emitGlobalUpdate(["Accounting"]);
    return debitId;
  }

  const id = uuidv4();
  const normalized = normalizeVoucherInput(data);

  const voucherData = {
    id,
    bankName: normalized.bankName,
    date: data.date,
    voucherType: data.voucherType,
    transactionSide: data.transactionSide,
    amount: data.amount,
    paymentMode: normalized.mode,
    chequeStatus: normalized.chequeStatus,
    chequeDate: normalized.chequeDate,
    clearingDate: normalized.clearingDate,
    chequePartyBank: normalized.chequePartyBank,
    referenceNo: data.referenceNo,
    particulars: data.particulars,
    narration: data.narration,
    userId: user.id,
    relatedEntityType: data.relatedEntityType || "NONE",
    relatedEntityId: data.relatedEntityId || null,
    status,
    approvedBy,
  };

  await repo.insertVoucher(voucherData);

  emitGlobalUpdate(["Accounting"]);

  const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];
  if (user.role !== "SUPER_ADMIN") {
    targets.push({ target_type: "ROLE", target_value: "ADMIN" });
  }

  await processNewNotification(
    {
      type: "NEW_VOUCHER",
      title: "New Voucher Posted",
      message: `${data.voucherType} of ₹${data.amount} recorded for ${data.particulars} by ${user.name}.`,
      reference_module: "accounting",
      reference_id: id,
    },
    targets,
  );

  return id;
};

export const approveVoucher = async (id, status, user) => {
  if (user.role !== "SUPER_ADMIN") {
    throw new Error("UNAUTHORIZED_ACTION");
  }

  const voucher = await repo.getVoucherByIdDB(id);
  if (!voucher) throw new Error("VOUCHER_NOT_FOUND");

  if (voucher.contra_pair_id) {
    await repo.approveContraPairInDB(voucher.contra_pair_id, status, user.id);
  } else {
    await repo.approveVoucherInDB(id, status, user.id);
  }
  emitGlobalUpdate(["Accounting"]);

  await processNewNotification(
    {
      type: "VOUCHER_APPROVAL",
      title: `Voucher ${status}`,
      message: `Voucher for ${voucher.particulars} was ${status} by ${user.name}.`,
      reference_module: "accounting",
      reference_id: id,
    },
    [{ target_type: "ROLE", target_value: "ADMIN" }],
  );
};

export const updateVoucher = async (id, data, user) => {
  const oldVoucher = await repo.getVoucherByIdDB(id);
  if (!oldVoucher) throw new Error("VOUCHER_NOT_FOUND");
  if (oldVoucher.source_module) {
    throw new Error("AUTO_VOUCHER_LOCKED");
  }

  if (oldVoucher.contra_pair_id && data.fromAccount && data.toAccount) {
    const fromAcc = String(data.fromAccount).trim();
    const toAcc = String(data.toAccount).trim();
    if (fromAcc === toAcc) {
      throw new Error("From Account and To Account must be different for Contra entries");
    }
    const common = {
      voucher_date: toSqlDate(data.date),
      amount: data.amount,
      reference_no: data.referenceNo || "CONTRA",
      narration: data.narration || `Contra: ${fromAcc} -> ${toAcc}`,
    };
    await repo.updateContraPairTx(
      oldVoucher.contra_pair_id,
      {
        ...common,
        bank_name: fromAcc,
        payment_mode: fromAcc === CASH_ACCOUNT_KEY ? "CASH" : data.paymentMode || "BANK_TRANSFER",
        particulars: data.particulars || `Transfer to ${toAcc === CASH_ACCOUNT_KEY ? "Cash in Hand" : toAcc}`,
      },
      {
        ...common,
        bank_name: toAcc,
        payment_mode: toAcc === CASH_ACCOUNT_KEY ? "CASH" : data.paymentMode || "BANK_TRANSFER",
        particulars: data.particulars || `Transfer from ${fromAcc === CASH_ACCOUNT_KEY ? "Cash in Hand" : fromAcc}`,
      },
    );
    emitGlobalUpdate(["Accounting"]);
    return;
  }

  const normalized = normalizeVoucherInput(data);

  const updateData = {
    voucher_date: toSqlDate(data.date),
    bank_name: normalized.bankName,
    voucher_type: data.voucherType,
    transaction_side: data.transactionSide,
    amount: data.amount,
    payment_mode: normalized.mode,
    cheque_status: normalized.chequeStatus,
    cheque_date: normalized.chequeDate,
    clearing_date: normalized.clearingDate,
    cheque_party_bank: normalized.chequePartyBank,
    reference_no: data.referenceNo,
    particulars: data.particulars,
    narration: data.narration,
  };

  if (data.relatedEntityType) updateData.related_entity_type = data.relatedEntityType;
  if (data.relatedEntityId !== undefined) updateData.related_entity_id = data.relatedEntityId;

  await repo.updateVoucherInDB(id, updateData);

  emitGlobalUpdate(["Accounting"]);

  const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];
  if (user.role !== "SUPER_ADMIN") {
    targets.push({ target_type: "ROLE", target_value: "ADMIN" });
  }
  await processNewNotification(
    {
      type: "VOUCHER_UPDATED",
      title: "Voucher Modified",
      message: `Voucher for ${oldVoucher.particulars} was updated by ${user.name}.`,
      reference_module: "accounting",
      reference_id: id,
    },
    targets,
  );
};

export const updateChequeStatus = async (id, data, user) => {
  if (user.role !== "SUPER_ADMIN" && user.role !== "ADMIN") {
    throw new Error("UNAUTHORIZED_ACTION");
  }

  const result = await repo.updateChequeStatusTx(id, {
    chequeStatus: data.chequeStatus,
    clearingDate: data.clearingDate,
    chequeRemarks: data.chequeRemarks,
  });

  emitGlobalUpdate(["Accounting", "Sales", "Supplier"]);
  return result;
};

export const removeVoucher = async (id, user) => {
  const voucherDetails = await repo.getVoucherByIdDB(id);
  if (!voucherDetails) throw new Error("VOUCHER_NOT_FOUND");
  if (voucherDetails.source_module) {
    throw new Error("AUTO_VOUCHER_LOCKED");
  }

  const affectedRows = voucherDetails.contra_pair_id
    ? await repo.deleteContraPairFromDB(voucherDetails.contra_pair_id)
    : await repo.deleteVoucherFromDB(id);

  await removeRelatedNotifications(id, "accounting");

  emitGlobalUpdate(["Accounting"]);

  if (affectedRows > 0) {
    const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];
    if (user.role !== "SUPER_ADMIN") {
      targets.push({ target_type: "ROLE", target_value: "ADMIN" });
    }
    await processNewNotification(
      {
        type: "VOUCHER_DELETED",
        title: "Voucher Deleted",
        message: `Voucher (ID: ${id}) for ₹${voucherDetails.amount} was deleted by ${user.name}.`,
        reference_module: "accounting",
        reference_id: id,
      },
      targets,
    );
  }
  return affectedRows;
};
