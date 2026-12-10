import db from "../config/db.js";
import { toSqlDate } from "../utils/bankVoucherSync.js";

export const fetchAllVouchers = async () => {
  const [rows] = await db.query(`
    SELECT av.*,
      c.name AS customer_name,
      s.name AS supplier_name
    FROM accounting_vouchers av
    LEFT JOIN customers c ON av.related_entity_type = 'CUSTOMER' AND av.related_entity_id = c.id
    LEFT JOIN suppliers s ON av.related_entity_type = 'SUPPLIER' AND av.related_entity_id = s.id
    ORDER BY av.voucher_date DESC, av.created_at DESC
  `);
  return rows;
};

export const getVoucherByIdDB = async (id) => {
  const [rows] = await db.query(
    `SELECT * FROM accounting_vouchers WHERE id = ?`,
    [id],
  );
  return rows[0];
};

export const insertVoucher = async (data, conn = db) => {
  await conn.query(
    `INSERT INTO accounting_vouchers (
      id, bank_name, voucher_date, voucher_type, transaction_side, amount,
      payment_mode, cheque_status, cheque_date, clearing_date, cheque_party_bank, cheque_remarks,
      reference_no, particulars, narration, created_by, related_entity_type, related_entity_id,
      status, approved_by, source_module, source_id, contra_pair_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.id,
      data.bankName,
      toSqlDate(data.date),
      data.voucherType,
      data.transactionSide,
      data.amount,
      data.paymentMode,
      data.chequeStatus || null,
      data.chequeDate ? toSqlDate(data.chequeDate) : null,
      data.clearingDate ? toSqlDate(data.clearingDate) : null,
      data.chequePartyBank || null,
      data.chequeRemarks || null,
      data.referenceNo || null,
      data.particulars,
      data.narration || null,
      data.userId,
      data.relatedEntityType || "NONE",
      data.relatedEntityId || null,
      data.status || "PENDING",
      data.approvedBy || null,
      data.sourceModule || null,
      data.sourceId || null,
      data.contraPairId || null,
    ],
  );
};

export const insertContraPairTx = async (debitLeg, creditLeg) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await insertVoucher(debitLeg, connection);
    await insertVoucher(creditLeg, connection);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const updateVoucherInDB = async (id, data) => {
  const keys = Object.keys(data);
  const queryParts = keys.map((key) => `${key} = ?`);
  const params = Object.values(data);
  params.push(id);

  const query = `UPDATE accounting_vouchers SET ${queryParts.join(", ")} WHERE id = ?`;
  const [result] = await db.query(query, params);
  return result.affectedRows;
};

export const updateContraPairTx = async (contraPairId, debitUpdates, creditUpdates) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    for (const [side, upd] of [
      ["DEBIT", debitUpdates],
      ["CREDIT", creditUpdates],
    ]) {
      const keys = Object.keys(upd);
      if (keys.length === 0) continue;
      const setClause = keys.map((k) => `${k} = ?`).join(", ");
      const params = [...Object.values(upd), contraPairId, side];
      await connection.query(
        `UPDATE accounting_vouchers SET ${setClause} WHERE contra_pair_id = ? AND transaction_side = ?`,
        params,
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const deleteVoucherFromDB = async (id) => {
  const [result] = await db.query(
    `DELETE FROM accounting_vouchers WHERE id = ?`,
    [id],
  );
  return result.affectedRows;
};

export const deleteContraPairFromDB = async (contraPairId) => {
  const [result] = await db.query(
    `DELETE FROM accounting_vouchers WHERE contra_pair_id = ?`,
    [contraPairId],
  );
  return result.affectedRows;
};

export const approveVoucherInDB = async (id, status, userId) => {
  const [result] = await db.query(
    `UPDATE accounting_vouchers SET status = ?, approved_by = ? WHERE id = ?`,
    [status, userId, id],
  );
  return result.affectedRows;
};

export const approveContraPairInDB = async (contraPairId, status, userId) => {
  const [result] = await db.query(
    `UPDATE accounting_vouchers SET status = ?, approved_by = ? WHERE contra_pair_id = ?`,
    [status, userId, contraPairId],
  );
  return result.affectedRows;
};

export const fetchDirectSettlementsDB = async () => {
  const [[spRows], [legacyRows]] = await Promise.all([
    db.query(`
      SELECT
        CONCAT('direct-sp-', sp.id) AS id,
        DATE(COALESCE(sp.payment_date, s.sale_date)) AS voucher_date,
        'DIRECT_SETTLEMENT' AS voucher_type,
        'DIRECT' AS transaction_side,
        sp.amount AS amount,
        UPPER(COALESCE(sp.payment_mode, 'BANK_TRANSFER')) AS payment_mode,
        'DIRECT_TO_SUPPLIER' AS bank_name,
        sp.reference_number AS reference_no,
        CONCAT('Direct: ', COALESCE(s.customer_name, 'Customer'), ' -> ', COALESCE(sup.name, 'Supplier')) AS particulars,
        CONCAT('Invoice ', s.invoice_number, ' settled directly with ', COALESCE(sup.name, 'Supplier')) AS narration,
        'APPROVED' AS status,
        'DIRECT_SALE_PAYMENT' AS source_module,
        CAST(sp.id AS CHAR) AS source_id,
        s.id AS sale_id,
        s.invoice_number AS invoice_number,
        s.customer_id AS customer_id,
        s.customer_name AS customer_name,
        sp.supplier_id AS supplier_id,
        sup.name AS supplier_name,
        sp.payment_date AS created_at
      FROM sales_payments sp
      JOIN sales s ON sp.sale_id = s.id
      LEFT JOIN suppliers sup ON sp.supplier_id = sup.id
      WHERE sp.recipient_type = 'SUPPLIER'
        AND sp.supplier_id IS NOT NULL
        AND sp.amount > 0
        AND (sp.cheque_status IS NULL OR sp.cheque_status != 'BOUNCED')
    `),
    db.query(`
      SELECT
        CONCAT('direct-sale-', s.id) AS id,
        DATE(s.sale_date) AS voucher_date,
        'DIRECT_SETTLEMENT' AS voucher_type,
        'DIRECT' AS transaction_side,
        s.amount_paid AS amount,
        'BANK_TRANSFER' AS payment_mode,
        'DIRECT_TO_SUPPLIER' AS bank_name,
        NULL AS reference_no,
        CONCAT('Direct: ', COALESCE(s.customer_name, 'Customer'), ' -> ', COALESCE(sup.name, 'Supplier')) AS particulars,
        CONCAT('Invoice ', s.invoice_number, ' settled directly with ', COALESCE(sup.name, 'Supplier')) AS narration,
        'APPROVED' AS status,
        'DIRECT_SALE' AS source_module,
        s.id AS source_id,
        s.id AS sale_id,
        s.invoice_number AS invoice_number,
        s.customer_id AS customer_id,
        s.customer_name AS customer_name,
        s.supplier_id AS supplier_id,
        sup.name AS supplier_name,
        s.created_at AS created_at
      FROM sales s
      LEFT JOIN suppliers sup ON s.supplier_id = sup.id
      WHERE s.supplier_id IS NOT NULL
        AND s.amount_paid > 0
        AND NOT EXISTS (
          SELECT 1 FROM sales_payments sp2
          WHERE sp2.sale_id = s.id AND sp2.recipient_type = 'SUPPLIER'
        )
    `),
  ]);

  return [...spRows, ...legacyRows].sort((a, b) => {
    const dateDiff =
      new Date(b.voucher_date || 0).getTime() -
      new Date(a.voucher_date || 0).getTime();
    if (dateDiff !== 0) return dateDiff;
    return (
      new Date(b.created_at || 0).getTime() -
      new Date(a.created_at || 0).getTime()
    );
  });
};

export const fetchAccountingSettingsDB = async () => {
  const [rows] = await db.query(
    `SELECT \`key\`, \`value\` FROM settings WHERE \`key\` IN ('bank_list', 'cash_opening_balance', 'bank_opening_balances')`,
  );
  const map = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  let bankList = [];
  try {
    bankList = JSON.parse(map.bank_list || "[]");
  } catch {
    bankList = [];
  }
  let bankOpeningBalances = {};
  try {
    bankOpeningBalances = JSON.parse(map.bank_opening_balances || "{}");
  } catch {
    bankOpeningBalances = {};
  }
  return {
    bankList: Array.isArray(bankList) ? bankList : [],
    cashOpeningBalance: Number(map.cash_opening_balance) || 0,
    bankOpeningBalances:
      bankOpeningBalances && typeof bankOpeningBalances === "object"
        ? bankOpeningBalances
        : {},
  };
};

export const getAccountingPositionAggregatesDB = async () => {
  const [accountFlows] = await db.query(`
    SELECT
      COALESCE(NULLIF(TRIM(bank_name), ''), 'CASH') AS account_name,
      SUM(CASE WHEN transaction_side = 'CREDIT' AND (payment_mode != 'CHEQUE' OR cheque_status = 'CLEARED') THEN amount ELSE 0 END) AS cleared_credits,
      SUM(CASE WHEN transaction_side = 'DEBIT' AND (payment_mode != 'CHEQUE' OR cheque_status = 'CLEARED') THEN amount ELSE 0 END) AS cleared_debits,
      SUM(CASE WHEN payment_mode = 'CHEQUE' AND cheque_status = 'PENDING' AND transaction_side = 'CREDIT' THEN amount ELSE 0 END) AS pending_cheques_in,
      SUM(CASE WHEN payment_mode = 'CHEQUE' AND cheque_status = 'PENDING' AND transaction_side = 'DEBIT' THEN amount ELSE 0 END) AS pending_cheques_out,
      SUM(CASE WHEN payment_mode = 'CHEQUE' AND cheque_status = 'PENDING' AND transaction_side = 'CREDIT' THEN 1 ELSE 0 END) AS pending_cheques_in_count,
      SUM(CASE WHEN payment_mode = 'CHEQUE' AND cheque_status = 'PENDING' AND transaction_side = 'DEBIT' THEN 1 ELSE 0 END) AS pending_cheques_out_count,
      SUM(CASE WHEN payment_mode = 'CHEQUE' AND cheque_status = 'BOUNCED' THEN amount ELSE 0 END) AS bounced_cheques_total
    FROM accounting_vouchers
    WHERE status = 'APPROVED'
    GROUP BY COALESCE(NULLIF(TRIM(bank_name), ''), 'CASH')
  `);

  const [[receivableRow]] = await db.query(`
    SELECT
      (SELECT COALESCE(SUM(opening_balance), 0) FROM customers)
      + (SELECT COALESCE(SUM(balance), 0) FROM sales)
      + (SELECT COALESCE(SUM(CASE WHEN transaction_side = 'DEBIT' THEN amount ELSE -amount END), 0)
         FROM accounting_vouchers
         WHERE related_entity_type = 'CUSTOMER' AND status = 'APPROVED' AND (source_module IS NULL OR source_module = ''))
      AS total_receivables
  `);

  const [[payableRow]] = await db.query(`
    SELECT
      (SELECT COALESCE(SUM(opening_balance), 0) FROM suppliers)
      + (SELECT COALESCE(SUM(balance_amount), 0) FROM supplier_bills)
      - (SELECT COALESCE(SUM(sp.amount), 0)
         FROM sales_payments sp
         WHERE sp.recipient_type = 'SUPPLIER'
           AND sp.supplier_id IS NOT NULL
           AND (sp.cheque_status IS NULL OR sp.cheque_status != 'BOUNCED'))
      - (SELECT COALESCE(SUM(s.amount_paid), 0)
         FROM sales s
         WHERE s.supplier_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM sales_payments sp2 WHERE sp2.sale_id = s.id AND sp2.recipient_type = 'SUPPLIER'
           ))
      + (SELECT COALESCE(SUM(CASE WHEN transaction_side = 'CREDIT' THEN amount ELSE -amount END), 0)
         FROM accounting_vouchers
         WHERE related_entity_type = 'SUPPLIER' AND status = 'APPROVED' AND (source_module IS NULL OR source_module = ''))
      AS total_payables
  `);

  const [[directRow]] = await db.query(`
    SELECT
      COALESCE((
        SELECT SUM(sp.amount)
        FROM sales_payments sp
        WHERE sp.recipient_type = 'SUPPLIER'
          AND sp.supplier_id IS NOT NULL
          AND (sp.cheque_status IS NULL OR sp.cheque_status != 'BOUNCED')
      ), 0)
      + COALESCE((
        SELECT SUM(s.amount_paid)
        FROM sales s
        WHERE s.supplier_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM sales_payments sp2 WHERE sp2.sale_id = s.id AND sp2.recipient_type = 'SUPPLIER'
          )
      ), 0) AS direct_settlements_total
  `);

  const [[pendingVoucherRow]] = await db.query(`
    SELECT COUNT(*) AS pending_approval_count
    FROM accounting_vouchers
    WHERE status = 'PENDING'
  `);

  return {
    accountFlows,
    totalReceivables: Number(receivableRow?.total_receivables) || 0,
    totalPayables: Number(payableRow?.total_payables) || 0,
    directSettlementsTotal: Number(directRow?.direct_settlements_total) || 0,
    pendingApprovalCount: Number(pendingVoucherRow?.pending_approval_count) || 0,
  };
};

export const updateChequeStatusTx = async (
  id,
  { chequeStatus, clearingDate, chequeRemarks },
) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [voucherRows] = await connection.query(
      `SELECT * FROM accounting_vouchers WHERE id = ? FOR UPDATE`,
      [id],
    );
    if (voucherRows.length === 0) {
      throw new Error("VOUCHER_NOT_FOUND");
    }

    const voucher = voucherRows[0];
    if (voucher.payment_mode !== "CHEQUE") {
      throw new Error("NOT_A_CHEQUE");
    }

    const nextStatus = String(chequeStatus || "").trim().toUpperCase();
    if (!["PENDING", "CLEARED", "BOUNCED"].includes(nextStatus)) {
      throw new Error("INVALID_CHEQUE_STATUS");
    }

    const prevStatus = voucher.cheque_status || "PENDING";
    const resolvedClearDate =
      nextStatus === "CLEARED"
        ? toSqlDate(clearingDate || new Date())
        : null;

    await connection.query(
      `UPDATE accounting_vouchers
       SET cheque_status = ?, clearing_date = ?, cheque_remarks = ?
       WHERE id = ?`,
      [
        nextStatus,
        resolvedClearDate,
        chequeRemarks ?? voucher.cheque_remarks ?? null,
        id,
      ],
    );

    if (voucher.source_module === "SALE_PAYMENT" && voucher.source_id) {
      const [payRows] = await connection.query(
        `SELECT * FROM sales_payments WHERE id = ? FOR UPDATE`,
        [voucher.source_id],
      );
      if (payRows.length > 0) {
        const payRow = payRows[0];
        await connection.query(
          `UPDATE sales_payments SET cheque_status = ?, clearing_date = ? WHERE id = ?`,
          [nextStatus, resolvedClearDate, voucher.source_id],
        );

        const wasBounced = prevStatus === "BOUNCED";
        const willBeBounced = nextStatus === "BOUNCED";

        if (wasBounced !== willBeBounced) {
          const [saleRows] = await connection.query(
            `SELECT total_amount, amount_paid, discount, balance FROM sales WHERE id = ? FOR UPDATE`,
            [payRow.sale_id],
          );
          if (saleRows.length > 0) {
            const delta = willBeBounced
              ? -Number(payRow.amount)
              : Number(payRow.amount);
            const newAmountPaid = Math.max(
              0,
              Number(saleRows[0].amount_paid) + delta,
            );
            const newBalance = Number(saleRows[0].balance) - delta;
            let paymentStatus = "PARTIALLY_PAID";
            if (newAmountPaid <= 0) {
              paymentStatus = "PENDING";
            } else if (newBalance <= 0) {
              paymentStatus = "PAID";
            }
            await connection.query(
              `UPDATE sales SET amount_paid = ?, balance = ?, payment_status = ?, updated_at = NOW() WHERE id = ?`,
              [newAmountPaid, newBalance, paymentStatus, payRow.sale_id],
            );
          }
        }
      }
    } else if (
      voucher.source_module === "SUPPLIER_PAYMENT" &&
      voucher.source_id
    ) {
      const [payRows] = await connection.query(
        `SELECT * FROM supplier_payments WHERE id = ? FOR UPDATE`,
        [voucher.source_id],
      );
      if (payRows.length > 0) {
        const payRow = payRows[0];
        await connection.query(
          `UPDATE supplier_payments SET cheque_status = ?, clearing_date = ? WHERE id = ?`,
          [nextStatus, resolvedClearDate, voucher.source_id],
        );

        const wasBounced = prevStatus === "BOUNCED";
        const willBeBounced = nextStatus === "BOUNCED";

        if (wasBounced !== willBeBounced && payRow.bill_id) {
          const delta = willBeBounced
            ? -Number(payRow.amount)
            : Number(payRow.amount);
          await connection.query(
            `UPDATE supplier_bills
             SET amount_paid = amount_paid + ?,
                 balance_amount = balance_amount - ?
             WHERE id = ?`,
            [delta, delta, payRow.bill_id],
          );
        }
      }
    }

    await connection.commit();
    return {
      id,
      prevStatus,
      chequeStatus: nextStatus,
      sourceModule: voucher.source_module,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const getCustomerLedgerDataDB = async (customerId) => {
  const [customers] = await db.query(
    `SELECT id, name, mobile, gstNumber, opening_balance FROM customers WHERE id = ? LIMIT 1`,
    [customerId],
  );
  if (customers.length === 0) return null;

  const [sales] = await db.query(
    `SELECT id, invoice_number, sale_date, total_amount, discount, amount_paid, balance, payment_status, created_at
     FROM sales
     WHERE customer_id = ?
     ORDER BY sale_date ASC, created_at ASC`,
    [customerId],
  );

  const [payments] = await db.query(
    `SELECT sp.id, sp.sale_id, s.invoice_number, sp.payment_mode, sp.recipient_type,
            sp.bank_name, sp.supplier_id, sup.name AS supplier_name, sp.reference_number,
            sp.cheque_status, sp.amount, sp.payment_date, sp.payment_date AS created_at
     FROM sales_payments sp
     JOIN sales s ON sp.sale_id = s.id
     LEFT JOIN suppliers sup ON sp.supplier_id = sup.id
     WHERE s.customer_id = ?
     ORDER BY sp.payment_date ASC, sp.id ASC`,
    [customerId],
  );

  const [returns] = await db.query(
    `SELECT r.id, r.return_number, r.original_sale_id, r.return_date, r.total_amount, r.discount_applied, r.net_refund, r.created_at
     FROM returns r
     JOIN sales s ON r.original_sale_id = s.id
     WHERE s.customer_id = ?
     ORDER BY r.return_date ASC, r.created_at ASC`,
    [customerId],
  );

  const [manualVouchers] = await db.query(
    `SELECT id, voucher_date, voucher_type, transaction_side, amount, payment_mode, bank_name, reference_no, particulars, narration, created_at
     FROM accounting_vouchers
     WHERE related_entity_type = 'CUSTOMER'
       AND related_entity_id = ?
       AND status = 'APPROVED'
       AND (source_module IS NULL OR source_module = '')
     ORDER BY voucher_date ASC, created_at ASC`,
    [customerId],
  );

  return {
    entity: customers[0],
    sales,
    payments,
    returns,
    manualVouchers,
  };
};

export const getSupplierLedgerDataDB = async (supplierId) => {
  const [suppliers] = await db.query(
    `SELECT id, name, mobile, gstNumber, opening_balance FROM suppliers WHERE id = ? LIMIT 1`,
    [supplierId],
  );
  if (suppliers.length === 0) return null;

  const [bills] = await db.query(
    `SELECT id, bill_number, bill_date, total_amount, discount, amount_paid, balance_amount, created_at
     FROM supplier_bills
     WHERE supplier_id = ?
     ORDER BY bill_date ASC, created_at ASC`,
    [supplierId],
  );

  const [payments] = await db.query(
    `SELECT sp.id, sp.bill_id, sb.bill_number, sp.amount, sp.method, sp.bank_name,
            sp.payment_date, sp.reference_number, sp.cheque_status, sp.created_at
     FROM supplier_payments sp
     LEFT JOIN supplier_bills sb ON sp.bill_id = sb.id
     WHERE sp.supplier_id = ?
     ORDER BY sp.payment_date ASC, sp.created_at ASC`,
    [supplierId],
  );

  const [[spDirectRows], [legacyDirectRows]] = await Promise.all([
    db.query(
      `SELECT
         CONCAT('direct-sp-', sp.id) AS id,
         s.invoice_number,
         s.customer_name,
         sp.payment_date AS settlement_date,
         sp.payment_mode,
         sp.reference_number,
         sp.cheque_status,
         sp.amount,
         sp.payment_date AS created_at
       FROM sales_payments sp
       JOIN sales s ON sp.sale_id = s.id
       WHERE sp.recipient_type = 'SUPPLIER'
         AND sp.supplier_id = ?
         AND sp.amount > 0`,
      [supplierId],
    ),
    db.query(
      `SELECT
         CONCAT('direct-sale-', s.id) AS id,
         s.invoice_number,
         s.customer_name,
         s.sale_date AS settlement_date,
         'BANK_TRANSFER' AS payment_mode,
         NULL AS reference_number,
         NULL AS cheque_status,
         s.amount_paid AS amount,
         s.created_at
       FROM sales s
       WHERE s.supplier_id = ?
         AND s.amount_paid > 0
         AND NOT EXISTS (
           SELECT 1 FROM sales_payments sp2 WHERE sp2.sale_id = s.id AND sp2.recipient_type = 'SUPPLIER'
         )`,
      [supplierId],
    ),
  ]);

  const directSettlements = [...spDirectRows, ...legacyDirectRows].sort((a, b) => {
    const dateDiff =
      new Date(a.settlement_date || 0).getTime() -
      new Date(b.settlement_date || 0).getTime();
    if (dateDiff !== 0) return dateDiff;
    return (
      new Date(a.created_at || 0).getTime() -
      new Date(b.created_at || 0).getTime()
    );
  });

  const [manualVouchers] = await db.query(
    `SELECT id, voucher_date, voucher_type, transaction_side, amount, payment_mode, bank_name, reference_no, particulars, narration, created_at
     FROM accounting_vouchers
     WHERE related_entity_type = 'SUPPLIER'
       AND related_entity_id = ?
       AND status = 'APPROVED'
       AND (source_module IS NULL OR source_module = '')
     ORDER BY voucher_date ASC, created_at ASC`,
    [supplierId],
  );

  return {
    entity: suppliers[0],
    bills,
    payments,
    directSettlements,
    manualVouchers,
  };
};
