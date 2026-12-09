import db from "../config/db.js";

export const fetchCompanyDetailsDB = async () => {
  const [rows] = await db.query("SELECT * FROM company_details WHERE id = 1");
  return rows;
};

export const updateCompanyDetailsDB = async (data) => {
  const query = `UPDATE company_details SET name = ?, email = ?, mobile = ?, address = ?, logo_url = ?, gst_number = ?, pan_number = ? WHERE id = 1`;
  const [result] = await db.query(query, [
    data.name,
    data.email,
    data.mobile,
    data.address,
    data.logoUrl,
    data.gstNumber,
    data.panNumber,
  ]);
  return result.affectedRows;
};

export const fetchDummyCompanyDetailsDB = async () => {
  const [rows] = await db.query(
    "SELECT * FROM dummy_company_details WHERE id = 1",
  );
  return rows;
};

export const updateDummyCompanyDetailsDB = async (data) => {
  const query = `UPDATE dummy_company_details SET name = ?, email = ?, mobile = ?, address = ? WHERE id = 1`;
  const [result] = await db.query(query, [
    data.name,
    data.email,
    data.mobile,
    data.address,
  ]);
  return result.affectedRows;
};

export const fetchAllRolePermissionsDB = async () => {
  const [rows] = await db.query(
    "SELECT role, permissions FROM role_permissions where role != 'SUPER_ADMIN'",
  );
  return rows;
};

export const fetchRolePermissionDB = async (role) => {
  const [rows] = await db.query(
    "SELECT permissions FROM role_permissions WHERE role = ? AND role != 'SUPER_ADMIN'",
    [role],
  );
  return rows;
};

export const upsertRolePermissionDB = async (role, jsonPermissions) => {
  const query = `INSERT INTO role_permissions (role, permissions) VALUES (?, ?) ON DUPLICATE KEY UPDATE permissions = ?`;
  await db.query(query, [role, jsonPermissions, jsonPermissions]);
};

export const fetchAllSettingsDB = async () => {
  const [rows] = await db.query("SELECT `key`, `value`, `group` FROM settings");
  return rows;
};

export const upsertSettingDB = async (group, key, value) => {
  const query = `
    INSERT INTO settings (\`group\`, \`key\`, \`value\`) 
    VALUES (?, ?, ?) 
    ON DUPLICATE KEY UPDATE 
    value = VALUES(value), \`group\` = VALUES(\`group\`)
  `;
  const [result] = await db.query(query, [group, key, String(value)]);
  return result.affectedRows;
};

export const getSettingValueByKeyDB = async (key) => {
  const [rows] = await db.query(
    "SELECT `value` FROM settings WHERE `key` = ?",
    [key],
  );

  if (rows.length === 0) return null;

  const value = rows[0].value;

  return value;
};

export const getEmployeeAuthByIdDB = async (userId) => {
  const [rows] = await db.query(
    "SELECT id, role, password FROM employees WHERE id = ? LIMIT 1",
    [userId],
  );
  return rows[0] || null;
};

const CLEANUP_TARGET_TABLES = [
  "notification_reads",
  "notification_targets",
  "notifications",
  "return_items",
  "returns",
  "sales_payments",
  "sale_items",
  "sales",
  "payment_entries",
  "supplier_payments",
  "supplier_bill_items",
  "supplier_bills",
  "supplier_order_items",
  "supplier_orders",
  "suppliers",
  "customer_item_prices",
  "product_last_prices",
  "customers",
  "reference_point_transactions",
  "reference_redemptions",
  "references",
  "accounting_vouchers",
  "salary_records",
  "salary_advances",
  "leaves",
  "expenses",
  "inventory",
  "internal_payments",
  "internal_ledgers",
];

export const cleanupBusinessDataTx = async () => {
  const connection = await db.getConnection();
  try {
    const [existingRows] = await connection.query(
      "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE()",
    );
    const existingSet = new Set(existingRows.map((r) => r.TABLE_NAME));

    await connection.query("SET FOREIGN_KEY_CHECKS = 0");
    await connection.beginTransaction();

    const clearedTables = [];
    for (const table of CLEANUP_TARGET_TABLES) {
      if (existingSet.has(table)) {
        await connection.query(`DELETE FROM \`${table}\``);
        clearedTables.push(table);
      }
    }

    if (existingSet.has("employees")) {
      await connection.query(
        "DELETE FROM employees WHERE role != 'SUPER_ADMIN'",
      );
      clearedTables.push("employees (non-super-admin)");
    }

    await connection.query(
      `INSERT INTO settings (\`group\`, \`key\`, \`value\`) VALUES
        ('accounting', 'cash_opening_balance', '0'),
        ('accounting', 'bank_opening_balances', '{}')
       ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
    );

    await connection.commit();
    return { clearedTables };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.query("SET FOREIGN_KEY_CHECKS = 1").catch(() => {});
    connection.release();
  }
};
