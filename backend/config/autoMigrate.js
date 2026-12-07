import db from "./db.js";

const runSafe = async (label, fn) => {
  try {
    await fn();
  } catch (error) {
    console.error(`[Migration] Step failed (${label}):`, error.message);
  }
};

const ensureColumn = async (table, column, definition) => {
  const [cols] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  if (cols.length === 0) {
    console.log(`[Migration] Adding ${table}.${column}...`);
    await db.query(`ALTER TABLE \`${table}\` ADD COLUMN ${definition}`);
    console.log(`[Migration] Added ${table}.${column}.`);
  }
};

export const runAutoMigrations = async () => {
  // 1. Inventory columns
  await runSafe("inventory.min_stock_threshold", () =>
    ensureColumn("inventory", "min_stock_threshold", "min_stock_threshold INT DEFAULT NULL AFTER available_stock"),
  );
  await runSafe("inventory.last_sold_price", () =>
    ensureColumn("inventory", "last_sold_price", "last_sold_price DECIMAL(10,2) DEFAULT NULL AFTER selling_price"),
  );
  await runSafe("inventory.alt_unit", () =>
    ensureColumn("inventory", "alt_unit", "alt_unit VARCHAR(50) DEFAULT NULL AFTER unit"),
  );
  await runSafe("inventory.alt_unit_conversion", () =>
    ensureColumn("inventory", "alt_unit_conversion", "alt_unit_conversion DECIMAL(15,4) DEFAULT NULL AFTER alt_unit"),
  );

  // 2. Supplier orders transport columns
  await runSafe("supplier_orders.transport", async () => {
    await ensureColumn("supplier_orders", "transport_name", "transport_name VARCHAR(100) DEFAULT NULL AFTER order_type");
    await ensureColumn("supplier_orders", "transport_contact", "transport_contact VARCHAR(20) DEFAULT NULL AFTER transport_name");
    await ensureColumn("supplier_orders", "lr_number", "lr_number VARCHAR(50) DEFAULT NULL AFTER transport_contact");
    await ensureColumn("supplier_orders", "transport_mode", "transport_mode ENUM('ROAD','RAIL','AIR','SEA','COURIER') DEFAULT 'ROAD' AFTER lr_number");
    await ensureColumn("supplier_orders", "expected_delivery_date", "expected_delivery_date DATE DEFAULT NULL AFTER transport_mode");
    await ensureColumn("supplier_orders", "freight_amount", "freight_amount DECIMAL(10,2) DEFAULT 0.00 AFTER expected_delivery_date");
    await ensureColumn("supplier_orders", "transport_notes", "transport_notes TEXT DEFAULT NULL AFTER freight_amount");
  });

  // 3. Supplier bills gst_type column
  await runSafe("supplier_bills.gst_type", () =>
    ensureColumn("supplier_bills", "gst_type", "gst_type ENUM('LOCAL','INTERSTATE','NONE') DEFAULT NULL AFTER vehicle_number"),
  );

  // 4. selected_unit across line item tables
  await runSafe("supplier_order_items.selected_unit", () =>
    ensureColumn("supplier_order_items", "selected_unit", "selected_unit VARCHAR(50) DEFAULT NULL AFTER unit"),
  );
  await runSafe("supplier_bill_items.selected_unit", () =>
    ensureColumn("supplier_bill_items", "selected_unit", "selected_unit VARCHAR(50) DEFAULT NULL AFTER unit"),
  );
  await runSafe("sale_items.selected_unit", () =>
    ensureColumn("sale_items", "selected_unit", "selected_unit VARCHAR(50) DEFAULT NULL AFTER unit"),
  );
  await runSafe("sale_items.description", () =>
    ensureColumn("sale_items", "description", "description TEXT DEFAULT NULL AFTER name"),
  );
  await runSafe("return_items.selected_unit", () =>
    ensureColumn("return_items", "selected_unit", "selected_unit VARCHAR(50) DEFAULT NULL AFTER unit"),
  );

  // 5. Sales direct supplier attachment
  await runSafe("sales.supplier_id", () =>
    ensureColumn("sales", "supplier_id", "supplier_id VARCHAR(50) DEFAULT NULL AFTER customer_id"),
  );

  // 6. Price history tables (used by createSaleTx / updateSaleTx)
  await runSafe("product_last_prices", () =>
    db.query(`
      CREATE TABLE IF NOT EXISTS product_last_prices (
        product_id VARCHAR(50) PRIMARY KEY,
        last_price DECIMAL(12,2) NOT NULL,
        last_sale_id VARCHAR(50) DEFAULT NULL,
        last_sale_date DATE DEFAULT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `),
  );

  await runSafe("customer_item_prices", () =>
    db.query(`
      CREATE TABLE IF NOT EXISTS customer_item_prices (
        id VARCHAR(50) PRIMARY KEY,
        customer_id VARCHAR(50) NOT NULL,
        product_id VARCHAR(50) NOT NULL,
        last_price DECIMAL(12,2) NOT NULL,
        last_sale_id VARCHAR(50) DEFAULT NULL,
        last_sale_date DATE DEFAULT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_customer_product (customer_id, product_id),
        INDEX idx_cip_customer (customer_id),
        INDEX idx_cip_product (product_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `),
  );

  // 7. Reference redemptions table
  await runSafe("reference_redemptions", () =>
    db.query(`
      CREATE TABLE IF NOT EXISTS reference_redemptions (
        id VARCHAR(50) PRIMARY KEY,
        reference_id VARCHAR(36) NOT NULL,
        points_redeemed INT NOT NULL,
        redemption_type ENUM('CASH', 'BANK_TRANSFER', 'UPI', 'DISCOUNT_VOUCHER', 'GIFT') DEFAULT 'CASH',
        amount DECIMAL(12,2) DEFAULT 0.00,
        remarks TEXT,
        created_by VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ref_id (reference_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `),
  );

  // 8. Ensure company_details & dummy_company_details default rows exist
  await runSafe("company_details", async () => {
    const [rows] = await db.query(`SELECT id FROM company_details WHERE id = 1`);
    if (rows.length === 0) {
      await db.query(`
        INSERT INTO company_details (id, name, email, mobile, address, logo_url, gst_number, pan_number)
        VALUES (1, 'Dinesh Iron Plywood Store', '', '', '', '', '', '')
        ON DUPLICATE KEY UPDATE id=1
      `);
    }
  });

  await runSafe("dummy_company_details", async () => {
    const [rows] = await db.query(`SELECT id FROM dummy_company_details WHERE id = 1`);
    if (rows.length === 0) {
      await db.query(`
        INSERT INTO dummy_company_details (id, name, email, mobile, address)
        VALUES (1, 'Company', 'company@example.com', '', '')
        ON DUPLICATE KEY UPDATE id=1
      `);
    }
  });

  // 9. Bank account tracking & auto-synced accounting vouchers
  await runSafe("sales_payments.bank_name", () =>
    ensureColumn("sales_payments", "bank_name", "bank_name VARCHAR(100) DEFAULT NULL AFTER payment_mode"),
  );
  await runSafe("sales_payments.recipient_type", () =>
    ensureColumn("sales_payments", "recipient_type", "recipient_type VARCHAR(20) NOT NULL DEFAULT 'STORE' AFTER payment_mode"),
  );
  await runSafe("sales_payments.supplier_id", () =>
    ensureColumn("sales_payments", "supplier_id", "supplier_id VARCHAR(50) DEFAULT NULL AFTER bank_name"),
  );
  await runSafe("internal_payments.sales_payment_id", () =>
    ensureColumn("internal_payments", "sales_payment_id", "sales_payment_id INT DEFAULT NULL AFTER reference_number"),
  );
  await runSafe("supplier_payments.bank_name", () =>
    ensureColumn("supplier_payments", "bank_name", "bank_name VARCHAR(100) DEFAULT NULL AFTER method"),
  );
  await runSafe("internal_payments.bank_name", () =>
    ensureColumn("internal_payments", "bank_name", "bank_name VARCHAR(100) DEFAULT NULL AFTER payment_mode"),
  );
  await runSafe("reference_redemptions.bank_name", () =>
    ensureColumn("reference_redemptions", "bank_name", "bank_name VARCHAR(100) DEFAULT NULL AFTER payment_mode"),
  );
  await runSafe("expenses.bank_name", () =>
    ensureColumn("expenses", "bank_name", "bank_name VARCHAR(100) DEFAULT NULL AFTER method"),
  );
  await runSafe("accounting_vouchers.source_module", () =>
    ensureColumn("accounting_vouchers", "source_module", "source_module VARCHAR(50) DEFAULT NULL AFTER approved_by"),
  );
  await runSafe("accounting_vouchers.source_id", () =>
    ensureColumn("accounting_vouchers", "source_id", "source_id VARCHAR(50) DEFAULT NULL AFTER source_module"),
  );

  console.log("[Migration] All schema checks completed successfully.");
};
