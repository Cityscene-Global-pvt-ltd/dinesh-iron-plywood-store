import db from "../config/db.js";
import { v4 as uuidv4 } from "uuid";
import {
  assertBankIfConfigured,
  deleteAutoBankVoucherTx,
  upsertAutoBankVoucherTx,
} from "../utils/bankVoucherSync.js";

export const fetchAllReferencesDB = async () => {
  const [rows] = await db.query(
    `SELECT * FROM \`references\` ORDER BY created_at DESC`,
  );
  return rows;
};

export const getReferenceByIdDB = async (id) => {
  const [rows] = await db.query(`SELECT * FROM \`references\` WHERE id = ?`, [
    id,
  ]);
  return rows[0];
};

export const insertReferenceDB = async (data) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const openingPoints = Math.max(0, Math.round(Number(data.openingPoints) || 0));
    const totalPoints = Math.max(openingPoints, Math.round(Number(data.points ?? openingPoints) || 0));

    await connection.query(
      `INSERT INTO \`references\` (
        id, reference_number, name, email, mobile, address,
        opening_points, points, redeemed_points, status, remarks, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        data.id,
        data.referenceNumber,
        data.name,
        data.email,
        data.mobile,
        data.address,
        openingPoints,
        totalPoints,
        data.redeemedPoints || 0,
        data.status,
        data.remarks,
        data.creator,
      ],
    );

    if (openingPoints > 0) {
      await connection.query(
        `INSERT INTO reference_point_transactions (
          id, reference_id, entry_type, points, notes, transaction_date, created_by
        ) VALUES (?, ?, 'OPENING', ?, ?, ?, ?)`,
        [
          uuidv4(),
          data.id,
          openingPoints,
          "Opening Balance",
          new Date().toISOString().slice(0, 10),
          data.creatorName || data.creator || null,
        ],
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

export const updateReferenceDB = async (id, data) => {
  const query = `
    UPDATE \`references\` 
    SET name = ?, email = ?, mobile = ?, address = ?, points = ?, 
        redeemed_points = ?, status = ?, remarks = ?, updated_at = NOW()
    WHERE id = ?
  `;
  const [result] = await db.query(query, [
    data.name,
    data.email,
    data.mobile,
    data.address,
    data.points,
    data.redeemedPoints,
    data.status,
    data.remarks,
    id,
  ]);
  return result.affectedRows;
};

export const deleteReferenceDB = async (id) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      `DELETE FROM reference_point_transactions WHERE reference_id = ?`,
      [id],
    );
    const [result] = await connection.query(`DELETE FROM \`references\` WHERE id = ?`, [
      id,
    ]);
    await connection.commit();
    return result.affectedRows;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const redeemReferencePointsTx = async (redemptionData) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [refRows] = await connection.query(
      `SELECT id, name, points, redeemed_points, status FROM \`references\` WHERE id = ? FOR UPDATE`,
      [redemptionData.referenceId],
    );

    if (refRows.length === 0) {
      throw new Error("REFERENCE_NOT_FOUND");
    }

    const ref = refRows[0];
    const currentPoints = Number(ref.points || 0);
    const alreadyRedeemed = Number(ref.redeemed_points || 0);
    const availablePoints = currentPoints - alreadyRedeemed;

    if (redemptionData.points > availablePoints) {
      throw new Error(`INSUFFICIENT_POINTS: Available points are ${availablePoints}, requested ${redemptionData.points}`);
    }

    await assertBankIfConfigured(
      connection,
      redemptionData.paymentMode || "CASH",
      redemptionData.bankName,
      redemptionData.amount,
    );

    await connection.query(
      `INSERT INTO reference_redemptions (
        id, reference_id, points, amount, payment_mode, bank_name, reference_no, 
        notes, redemption_date, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        redemptionData.id,
        redemptionData.referenceId,
        redemptionData.points,
        redemptionData.amount,
        redemptionData.paymentMode || "CASH",
        redemptionData.bankName || null,
        redemptionData.referenceNo || null,
        redemptionData.notes || null,
        redemptionData.redemptionDate,
        redemptionData.createdBy || null,
      ],
    );

    await upsertAutoBankVoucherTx(connection, {
      sourceModule: "REFERENCE_REDEMPTION",
      sourceId: redemptionData.id,
      bankName: redemptionData.bankName,
      date: redemptionData.redemptionDate,
      voucherType: "EXPENSE",
      transactionSide: "DEBIT",
      amount: redemptionData.amount,
      paymentMode: redemptionData.paymentMode || "CASH",
      referenceNo: redemptionData.referenceNo,
      particulars: `Reference Redemption - ${ref.name}`,
      narration: redemptionData.notes || `Redeemed ${redemptionData.points} points`,
      userId: redemptionData.userId,
    });

    const updatedRedeemedPoints = alreadyRedeemed + Number(redemptionData.points);
    await connection.query(
      `UPDATE \`references\` SET redeemed_points = ?, updated_at = NOW() WHERE id = ?`,
      [updatedRedeemedPoints, redemptionData.referenceId],
    );

    await connection.commit();
    return {
      referenceId: redemptionData.referenceId,
      referenceName: ref.name,
      redeemedPoints: updatedRedeemedPoints,
      availablePoints: currentPoints - updatedRedeemedPoints,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const getRedemptionsByReferenceIdDB = async (referenceId) => {
  const [rows] = await db.query(
    `SELECT rr.*, r.name as reference_name, r.reference_number, r.mobile as reference_mobile
     FROM reference_redemptions rr
     JOIN \`references\` r ON rr.reference_id = r.id
     WHERE rr.reference_id = ?
     ORDER BY COALESCE(rr.redemption_date, DATE(rr.created_at)) DESC, rr.created_at DESC`,
    [referenceId],
  );
  return rows;
};

export const getAllRedemptionsDB = async () => {
  const [rows] = await db.query(
    `SELECT rr.*, r.name as reference_name, r.reference_number, r.mobile as reference_mobile
     FROM reference_redemptions rr
     JOIN \`references\` r ON rr.reference_id = r.id
     ORDER BY COALESCE(rr.redemption_date, DATE(rr.created_at)) DESC, rr.created_at DESC`,
  );
  return rows;
};

export const deleteRedemptionTx = async (redemptionId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT * FROM reference_redemptions WHERE id = ? FOR UPDATE`,
      [redemptionId],
    );

    if (rows.length === 0) {
      throw new Error("REDEMPTION_NOT_FOUND");
    }

    const redemption = rows[0];

    await connection.query(
      `UPDATE \`references\` 
       SET redeemed_points = GREATEST(0, redeemed_points - ?), updated_at = NOW() 
       WHERE id = ?`,
      [redemption.points, redemption.reference_id],
    );

    await connection.query(
      `DELETE FROM reference_redemptions WHERE id = ?`,
      [redemptionId],
    );

    await deleteAutoBankVoucherTx(connection, "REFERENCE_REDEMPTION", redemptionId);

    await connection.commit();
    return redemption;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const getExistingReferenceKeysDB = async () => {
  const [rows] = await db.query(
    `SELECT reference_number, mobile FROM \`references\``,
  );
  return rows;
};

export const bulkInsertReferencesDB = async (dataArray, ledgerArray = []) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const query = `
      INSERT INTO \`references\` (
        id, reference_number, name, email, mobile, address,
        opening_points, points, redeemed_points, status, remarks, created_by, created_at, updated_at
      ) VALUES ?
    `;
    let totalAffected = 0;
    const chunkSize = 500;
    for (let i = 0; i < dataArray.length; i += chunkSize) {
      const chunk = dataArray.slice(i, i + chunkSize);
      const [result] = await connection.query(query, [chunk]);
      totalAffected += result.affectedRows;
    }

    if (ledgerArray.length > 0) {
      const ledgerQuery = `
        INSERT INTO reference_point_transactions (
          id, reference_id, entry_type, points, notes, transaction_date, created_by
        ) VALUES ?
      `;
      for (let i = 0; i < ledgerArray.length; i += chunkSize) {
        const chunk = ledgerArray.slice(i, i + chunkSize);
        await connection.query(ledgerQuery, [chunk]);
      }
    }

    await connection.commit();
    return totalAffected;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const adjustReferencePointsTx = async ({
  id,
  referenceId,
  entryType,
  points,
  notes,
  transactionDate,
  createdBy,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [refRows] = await connection.query(
      `SELECT id, name, points, redeemed_points FROM \`references\` WHERE id = ? FOR UPDATE`,
      [referenceId],
    );
    if (refRows.length === 0) {
      throw new Error("REFERENCE_NOT_FOUND");
    }

    const ref = refRows[0];
    const currentPoints = Number(ref.points || 0);
    const redeemedPoints = Number(ref.redeemed_points || 0);
    const availablePoints = currentPoints - redeemedPoints;
    const adjustAmt = Math.round(Number(points) || 0);

    if (adjustAmt <= 0) {
      throw new Error("Points adjustment must be greater than 0");
    }

    let updatedPoints = currentPoints;
    if (entryType === "MANUAL_SUBTRACT") {
      if (adjustAmt > availablePoints) {
        throw new Error(
          `INSUFFICIENT_POINTS: Available points are ${availablePoints}, cannot subtract ${adjustAmt}`,
        );
      }
      updatedPoints = currentPoints - adjustAmt;
    } else if (entryType === "MANUAL_ADD") {
      updatedPoints = currentPoints + adjustAmt;
    } else {
      throw new Error("INVALID_ADJUSTMENT_TYPE");
    }

    await connection.query(
      `UPDATE \`references\` SET points = ?, updated_at = NOW() WHERE id = ?`,
      [updatedPoints, referenceId],
    );

    await connection.query(
      `INSERT INTO reference_point_transactions (
        id, reference_id, entry_type, points, notes, transaction_date, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id || uuidv4(),
        referenceId,
        entryType,
        adjustAmt,
        notes || null,
        transactionDate,
        createdBy || null,
      ],
    );

    await connection.commit();
    return {
      referenceId,
      referenceName: ref.name,
      entryType,
      points: adjustAmt,
      totalPoints: updatedPoints,
      availablePoints: updatedPoints - redeemedPoints,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const deletePointTransactionTx = async (entryId) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT * FROM reference_point_transactions WHERE id = ? FOR UPDATE`,
      [entryId],
    );
    if (rows.length === 0) {
      throw new Error("POINT_ENTRY_NOT_FOUND");
    }

    const entry = rows[0];
    if (!["MANUAL_ADD", "MANUAL_SUBTRACT"].includes(entry.entry_type)) {
      throw new Error("ENTRY_NOT_REVERTIBLE");
    }

    const [refRows] = await connection.query(
      `SELECT id, points, redeemed_points FROM \`references\` WHERE id = ? FOR UPDATE`,
      [entry.reference_id],
    );
    if (refRows.length === 0) {
      throw new Error("REFERENCE_NOT_FOUND");
    }

    const ref = refRows[0];
    const currentPoints = Number(ref.points || 0);
    const redeemedPoints = Number(ref.redeemed_points || 0);
    const entryPoints = Number(entry.points || 0);

    let updatedPoints = currentPoints;
    if (entry.entry_type === "MANUAL_ADD") {
      if (currentPoints - entryPoints < redeemedPoints) {
        throw new Error("CANNOT_REVERT_ALREADY_REDEEMED");
      }
      updatedPoints = currentPoints - entryPoints;
    } else {
      updatedPoints = currentPoints + entryPoints;
    }

    await connection.query(
      `UPDATE \`references\` SET points = ?, updated_at = NOW() WHERE id = ?`,
      [updatedPoints, entry.reference_id],
    );
    await connection.query(
      `DELETE FROM reference_point_transactions WHERE id = ?`,
      [entryId],
    );

    await connection.commit();
    return entry;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const getReferencePointsLedgerDB = async (referenceId) => {
  const [rows] = await db.query(
    `SELECT
       CONVERT(id USING utf8mb4) COLLATE utf8mb4_unicode_ci AS id,
       CONVERT(reference_id USING utf8mb4) COLLATE utf8mb4_unicode_ci AS reference_id,
       CONVERT(CAST(entry_type AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci AS entry_type,
       points,
       0 AS amount,
       CONVERT(CAST(NULL AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci AS payment_mode,
       CONVERT(CAST(NULL AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci AS bank_name,
       CONVERT(source_id USING utf8mb4) COLLATE utf8mb4_unicode_ci AS reference_no,
       CONVERT(notes USING utf8mb4) COLLATE utf8mb4_unicode_ci AS notes,
       transaction_date,
       CONVERT(created_by USING utf8mb4) COLLATE utf8mb4_unicode_ci AS created_by,
       created_at,
       'TRANSACTION' AS record_source
     FROM reference_point_transactions
     WHERE reference_id = ?
     UNION ALL
     SELECT
       CONVERT(id USING utf8mb4) COLLATE utf8mb4_unicode_ci AS id,
       CONVERT(reference_id USING utf8mb4) COLLATE utf8mb4_unicode_ci AS reference_id,
       CONVERT('REDEEM' USING utf8mb4) COLLATE utf8mb4_unicode_ci AS entry_type,
       points,
       amount,
       CONVERT(payment_mode USING utf8mb4) COLLATE utf8mb4_unicode_ci AS payment_mode,
       CONVERT(bank_name USING utf8mb4) COLLATE utf8mb4_unicode_ci AS bank_name,
       CONVERT(reference_no USING utf8mb4) COLLATE utf8mb4_unicode_ci AS reference_no,
       CONVERT(notes USING utf8mb4) COLLATE utf8mb4_unicode_ci AS notes,
       COALESCE(redemption_date, DATE(created_at)) AS transaction_date,
       CONVERT(created_by USING utf8mb4) COLLATE utf8mb4_unicode_ci AS created_by,
       created_at,
       'REDEMPTION' AS record_source
     FROM reference_redemptions
     WHERE reference_id = ?
     ORDER BY transaction_date DESC, created_at DESC`,
    [referenceId, referenceId],
  );
  return rows;
};
