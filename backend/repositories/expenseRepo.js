import db from "../config/db.js";
import {
  assertBankIfConfigured,
  deleteAutoBankVoucherTx,
  upsertAutoBankVoucherTx,
} from "../utils/bankVoucherSync.js";

export const createExpenseDB = async (expenseData) => {
  const {
    id,
    employeeId,
    category,
    amount,
    method,
    bankName,
    remarks,
    date,
    expenseType,
    creator,
    status,
  } = expenseData;
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    await assertBankIfConfigured(connection, method, bankName, amount);

    const [result] = await connection.query(
      `INSERT INTO expenses (id, employee_id, category, amount, method, bank_name, remarks, date, expense_type, created_by, created_at, updated_at, status) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), ?)`,
      [
        id,
        employeeId,
        category,
        amount,
        method,
        bankName || null,
        remarks,
        date,
        expenseType,
        creator,
        status,
      ],
    );

    if (status === "APPROVED") {
      await upsertAutoBankVoucherTx(connection, {
        sourceModule: "EXPENSE",
        sourceId: id,
        bankName,
        date,
        voucherType: "EXPENSE",
        transactionSide: "DEBIT",
        amount,
        paymentMode: method,
        referenceNo: null,
        particulars: `${expenseType === "OFFICE" ? "Office" : "Employee"} Expense - ${category}`,
        narration: remarks || "",
        userId: creator,
      });
    }

    await connection.commit();
    return result.affectedRows;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const getAllExpensesDB = async () => {
  const [rows] = await db.query(
    `SELECT e.*, emp.name as employeeName, emp.role as employeeRole 
     FROM expenses e
     LEFT JOIN employees emp ON e.employee_id = emp.id
     ORDER BY e.date DESC, e.created_at DESC`,
  );
  return rows;
};

export const updateExpenseDB = async (id, updateData, userId) => {
  const { category, amount, method, bankName, remarks, date, status, expenseType } = updateData;
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    await assertBankIfConfigured(connection, method, bankName, amount);

    const [result] = await connection.query(
      `UPDATE expenses 
       SET category = ?, amount = ?, method = ?, bank_name = ?, remarks = ?, date = ?, status = ?, updated_at = NOW() 
       WHERE id = ?`,
      [category, amount, method, bankName || null, remarks, date, status, id],
    );

    if (status === "APPROVED") {
      await upsertAutoBankVoucherTx(connection, {
        sourceModule: "EXPENSE",
        sourceId: id,
        bankName,
        date,
        voucherType: "EXPENSE",
        transactionSide: "DEBIT",
        amount,
        paymentMode: method,
        referenceNo: null,
        particulars: `${expenseType === "OFFICE" ? "Office" : "Employee"} Expense - ${category}`,
        narration: remarks || "",
        userId,
      });
    } else {
      await deleteAutoBankVoucherTx(connection, "EXPENSE", id);
    }

    await connection.commit();
    return result.affectedRows;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const deleteExpenseDB = async (id) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await deleteAutoBankVoucherTx(connection, "EXPENSE", id);
    const [result] = await connection.query(`DELETE FROM expenses WHERE id = ?`, [id]);
    await connection.commit();
    return result.affectedRows;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const getExpenseByIdDB = async (id) => {
  const [rows] = await db.query(
    `SELECT *
     FROM expenses 
     WHERE id = ?`,
    [id],
  );
  return rows[0];
};
