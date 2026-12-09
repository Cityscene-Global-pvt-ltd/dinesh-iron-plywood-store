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

  // 7. Reference redemptions table & full schema alignment
  await runSafe("reference_redemptions", () =>
    db.query(`
      CREATE TABLE IF NOT EXISTS reference_redemptions (
        id VARCHAR(36) PRIMARY KEY,
        reference_id VARCHAR(36) NOT NULL,
        points INT NOT NULL DEFAULT 0,
        amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        payment_mode VARCHAR(50) NOT NULL DEFAULT 'CASH',
        bank_name VARCHAR(100) DEFAULT NULL,
        reference_no VARCHAR(100) DEFAULT NULL,
        notes TEXT,
        redemption_date DATE DEFAULT NULL,
        created_by VARCHAR(100) DEFAULT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_ref_id (reference_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `),
  );
  await runSafe("reference_redemptions.align_columns", async () => {
    await ensureColumn("reference_redemptions", "points", "points INT NOT NULL DEFAULT 0");
    await ensureColumn("reference_redemptions", "payment_mode", "payment_mode VARCHAR(50) NOT NULL DEFAULT 'CASH'");
    await ensureColumn("reference_redemptions", "bank_name", "bank_name VARCHAR(100) DEFAULT NULL");
    await ensureColumn("reference_redemptions", "reference_no", "reference_no VARCHAR(100) DEFAULT NULL");
    await ensureColumn("reference_redemptions", "notes", "notes TEXT DEFAULT NULL");
    await ensureColumn("reference_redemptions", "redemption_date", "redemption_date DATE DEFAULT NULL");
    await ensureColumn("reference_redemptions", "updated_at", "updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP");

    const [legacyCols] = await db.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reference_redemptions'
         AND COLUMN_NAME IN ('points_redeemed', 'redemption_type', 'remarks')`,
    );
    const legacySet = new Set(legacyCols.map((c) => c.COLUMN_NAME));

    if (legacySet.has("points_redeemed")) {
      await db.query("ALTER TABLE reference_redemptions MODIFY COLUMN points_redeemed INT NULL DEFAULT 0");
      await db.query("UPDATE reference_redemptions SET points = COALESCE(NULLIF(points, 0), points_redeemed, 0)");
    }
    if (legacySet.has("redemption_type")) {
      await db.query("UPDATE reference_redemptions SET payment_mode = COALESCE(NULLIF(payment_mode, ''), CAST(redemption_type AS CHAR), 'CASH')");
    }
    if (legacySet.has("remarks")) {
      await db.query("UPDATE reference_redemptions SET notes = COALESCE(notes, remarks)");
    }
    await db.query(
      "UPDATE reference_redemptions SET redemption_date = COALESCE(redemption_date, DATE(created_at), CURRENT_DATE) WHERE redemption_date IS NULL",
    );
  });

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
  await runSafe("supplier_payments.bank_name", () =>
    ensureColumn("supplier_payments", "bank_name", "bank_name VARCHAR(100) DEFAULT NULL AFTER method"),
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

  // 10. Reference opening points balance & points ledger table
  await runSafe("references.opening_points", () =>
    ensureColumn("references", "opening_points", "opening_points INT NOT NULL DEFAULT 0 AFTER address"),
  );
  await runSafe("reference_point_transactions", () =>
    db.query(`
      CREATE TABLE IF NOT EXISTS reference_point_transactions (
        id VARCHAR(50) PRIMARY KEY,
        reference_id VARCHAR(36) NOT NULL,
        entry_type ENUM('OPENING', 'EARNED', 'MANUAL_ADD', 'MANUAL_SUBTRACT') NOT NULL,
        points INT NOT NULL,
        source_id VARCHAR(50) DEFAULT NULL,
        notes TEXT,
        transaction_date DATE NOT NULL,
        created_by VARCHAR(100) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_rpt_ref_date (reference_id, transaction_date)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `),
  );

  // 11. Inventory extended metadata (trade, model, code, company, expiry_date) & sale_items.model for print
  await runSafe("inventory.trade", () =>
    ensureColumn("inventory", "trade", "trade VARCHAR(100) DEFAULT NULL AFTER category"),
  );
  await runSafe("inventory.trade_backfill", () =>
    db.query("UPDATE inventory SET trade = type WHERE trade IS NULL AND type IS NOT NULL"),
  );
  await runSafe("inventory.model", () =>
    ensureColumn("inventory", "model", "model VARCHAR(100) DEFAULT NULL AFTER trade"),
  );
  await runSafe("inventory.code", () =>
    ensureColumn("inventory", "code", "code VARCHAR(100) DEFAULT NULL AFTER model"),
  );
  await runSafe("inventory.company", () =>
    ensureColumn("inventory", "company", "company VARCHAR(100) DEFAULT NULL AFTER code"),
  );
  await runSafe("inventory.expiry_date", () =>
    ensureColumn("inventory", "expiry_date", "expiry_date DATE DEFAULT NULL AFTER company"),
  );
  await runSafe("sale_items.model", () =>
    ensureColumn("sale_items", "model", "model VARCHAR(100) DEFAULT NULL AFTER name"),
  );

  // 12. Multi-ledger Accounting: Cheque lifecycle, Paired Contras, Cash ledger backfill & Opening balance keys
  await runSafe("accounting_vouchers.voucher_type_enum", async () => {
    await db.query(`
      ALTER TABLE accounting_vouchers
      MODIFY COLUMN voucher_type ENUM('SALES_RECEIPT','PURCHASE_PAYMENT','CONTRA','EXPENSE','DIRECT_SETTLEMENT','JOURNAL') NOT NULL
    `);
  });
  await runSafe("accounting_vouchers.cheque_columns", async () => {
    await ensureColumn("accounting_vouchers", "cheque_status", "cheque_status ENUM('PENDING','CLEARED','BOUNCED') DEFAULT NULL AFTER payment_mode");
    await ensureColumn("accounting_vouchers", "cheque_date", "cheque_date DATE DEFAULT NULL AFTER cheque_status");
    await ensureColumn("accounting_vouchers", "clearing_date", "clearing_date DATE DEFAULT NULL AFTER cheque_date");
    await ensureColumn("accounting_vouchers", "cheque_party_bank", "cheque_party_bank VARCHAR(100) DEFAULT NULL AFTER clearing_date");
    await ensureColumn("accounting_vouchers", "cheque_remarks", "cheque_remarks VARCHAR(255) DEFAULT NULL AFTER cheque_party_bank");
    await ensureColumn("accounting_vouchers", "contra_pair_id", "contra_pair_id VARCHAR(50) DEFAULT NULL AFTER source_id");
  });
  await runSafe("sales_payments.cheque_columns", async () => {
    await ensureColumn("sales_payments", "cheque_status", "cheque_status ENUM('PENDING','CLEARED','BOUNCED') DEFAULT NULL AFTER reference_number");
    await ensureColumn("sales_payments", "cheque_date", "cheque_date DATE DEFAULT NULL AFTER cheque_status");
    await ensureColumn("sales_payments", "clearing_date", "clearing_date DATE DEFAULT NULL AFTER cheque_date");
  });
  await runSafe("supplier_payments.cheque_columns", async () => {
    await ensureColumn("supplier_payments", "cheque_status", "cheque_status ENUM('PENDING','CLEARED','BOUNCED') DEFAULT NULL AFTER reference_number");
    await ensureColumn("supplier_payments", "cheque_date", "cheque_date DATE DEFAULT NULL AFTER cheque_status");
    await ensureColumn("supplier_payments", "clearing_date", "clearing_date DATE DEFAULT NULL AFTER cheque_date");
  });

  await runSafe("settings.accounting_opening_defaults", async () => {
    await db.query(`
      INSERT IGNORE INTO settings (\`group\`, \`key\`, \`value\`) VALUES
        ('accounting', 'cash_opening_balance', '0'),
        ('accounting', 'bank_opening_balances', '{}')
    `);
  });

  await runSafe("accounting.cash_cheque_backfill_v1", async () => {
    const [flagRows] = await db.query(
      "SELECT `value` FROM settings WHERE `key` = 'accounting_cash_cheque_backfill_v1' LIMIT 1",
    );
    if (flagRows.length > 0 && flagRows[0].value === "DONE") {
      return;
    }

    // Normalize any cash vouchers lacking 'CASH' bank label
    await db.query(`
      UPDATE accounting_vouchers
      SET bank_name = 'CASH'
      WHERE payment_mode = 'CASH' AND (bank_name IS NULL OR TRIM(bank_name) = '')
    `);

    // Backfill customer/supplier references on existing auto vouchers
    await db.query(`
      UPDATE accounting_vouchers av
      JOIN sales_payments sp ON av.source_module = 'SALE_PAYMENT' AND av.source_id = CAST(sp.id AS CHAR)
      JOIN sales s ON sp.sale_id = s.id
      SET av.related_entity_type = IF(s.customer_id IS NOT NULL, 'CUSTOMER', 'NONE'),
          av.related_entity_id = s.customer_id
      WHERE av.related_entity_id IS NULL AND s.customer_id IS NOT NULL
    `);
    await db.query(`
      UPDATE accounting_vouchers av
      JOIN supplier_payments sp ON av.source_module = 'SUPPLIER_PAYMENT' AND av.source_id = sp.id
      SET av.related_entity_type = IF(sp.supplier_id IS NOT NULL, 'SUPPLIER', 'NONE'),
          av.related_entity_id = sp.supplier_id
      WHERE av.related_entity_id IS NULL AND sp.supplier_id IS NOT NULL
    `);

    // Historical CASH sales receipts (store)
    await db.query(`
      INSERT INTO accounting_vouchers (
        id, bank_name, voucher_date, voucher_type, transaction_side, amount,
        payment_mode, reference_no, particulars, narration, created_by,
        related_entity_type, related_entity_id, status, source_module, source_id
      )
      SELECT
        UUID(), 'CASH', DATE(COALESCE(sp.payment_date, s.sale_date, CURRENT_DATE)),
        'SALES_RECEIPT', 'CREDIT', sp.amount, 'CASH',
        COALESCE(sp.reference_number, 'CASH_PAYMENT'),
        LEFT(CONCAT('Sale ', s.invoice_number, ' - ', COALESCE(s.customer_name, 'Customer')), 255),
        CONCAT('Cash receipt for ', s.invoice_number),
        LEFT(COALESCE(s.created_by, 'SYSTEM'), 50),
        IF(s.customer_id IS NOT NULL, 'CUSTOMER', 'NONE'), s.customer_id,
        'APPROVED', 'SALE_PAYMENT', CAST(sp.id AS CHAR)
      FROM sales_payments sp
      JOIN sales s ON sp.sale_id = s.id
      WHERE UPPER(TRIM(sp.payment_mode)) = 'CASH'
        AND sp.recipient_type = 'STORE'
        AND sp.amount > 0
        AND NOT EXISTS (
          SELECT 1 FROM accounting_vouchers av
          WHERE av.source_module = 'SALE_PAYMENT' AND av.source_id = CAST(sp.id AS CHAR)
        )
    `);

    // Historical CASH supplier payments
    await db.query(`
      INSERT INTO accounting_vouchers (
        id, bank_name, voucher_date, voucher_type, transaction_side, amount,
        payment_mode, reference_no, particulars, narration, created_by,
        related_entity_type, related_entity_id, status, source_module, source_id
      )
      SELECT
        UUID(), 'CASH', DATE(COALESCE(sp.payment_date, sb.bill_date, CURRENT_DATE)),
        'PURCHASE_PAYMENT', 'DEBIT', sp.amount, 'CASH',
        sp.reference_number,
        LEFT(CONCAT('Supplier Payment - ', COALESCE(sup.name, 'Supplier'), IF(sb.bill_number IS NOT NULL, CONCAT(' (Bill ', sb.bill_number, ')'), '')), 255),
        CONCAT('Cash payment for purchase bill ', COALESCE(sb.bill_number, sp.bill_id)),
        LEFT(COALESCE(sp.created_by, 'SYSTEM'), 50),
        IF(sp.supplier_id IS NOT NULL, 'SUPPLIER', 'NONE'), sp.supplier_id,
        'APPROVED', 'SUPPLIER_PAYMENT', sp.id
      FROM supplier_payments sp
      LEFT JOIN suppliers sup ON sp.supplier_id = sup.id
      LEFT JOIN supplier_bills sb ON sp.bill_id = sb.id
      WHERE UPPER(TRIM(sp.method)) = 'CASH'
        AND sp.amount > 0
        AND NOT EXISTS (
          SELECT 1 FROM accounting_vouchers av
          WHERE av.source_module = 'SUPPLIER_PAYMENT' AND av.source_id = sp.id
        )
    `);

    // Historical CASH approved expenses (includes salaries & approved advances)
    await db.query(`
      INSERT INTO accounting_vouchers (
        id, bank_name, voucher_date, voucher_type, transaction_side, amount,
        payment_mode, reference_no, particulars, narration, created_by,
        related_entity_type, related_entity_id, status, source_module, source_id
      )
      SELECT
        UUID(), 'CASH', DATE(COALESCE(e.date, CURRENT_DATE)),
        'EXPENSE', 'DEBIT', e.amount, 'CASH', NULL,
        LEFT(CONCAT(IF(e.expense_type = 'OFFICE', 'Office', 'Employee'), ' Expense - ', e.category, IF(emp.name IS NOT NULL, CONCAT(' (', emp.name, ')'), '')), 255),
        e.remarks,
        LEFT(COALESCE(e.created_by, 'SYSTEM'), 50),
        'NONE', NULL,
        'APPROVED', 'EXPENSE', e.id
      FROM expenses e
      LEFT JOIN employees emp ON e.employee_id = emp.id
      WHERE UPPER(TRIM(e.method)) = 'CASH'
        AND e.status = 'APPROVED'
        AND e.amount > 0
        AND NOT EXISTS (
          SELECT 1 FROM accounting_vouchers av
          WHERE av.source_module = 'EXPENSE' AND av.source_id = e.id
        )
    `);

    // Historical CASH reference redemptions
    await db.query(`
      INSERT INTO accounting_vouchers (
        id, bank_name, voucher_date, voucher_type, transaction_side, amount,
        payment_mode, reference_no, particulars, narration, created_by,
        related_entity_type, related_entity_id, status, source_module, source_id
      )
      SELECT
        UUID(), 'CASH', DATE(COALESCE(rr.redemption_date, CURRENT_DATE)),
        'EXPENSE', 'DEBIT', rr.amount, 'CASH', rr.reference_no,
        LEFT(CONCAT('Reference Redemption - ', COALESCE(r.name, 'Reference')), 255),
        COALESCE(rr.notes, CONCAT('Redeemed ', rr.points, ' points')),
        LEFT(COALESCE(rr.created_by, 'SYSTEM'), 50),
        'NONE', NULL,
        'APPROVED', 'REFERENCE_REDEMPTION', rr.id
      FROM reference_redemptions rr
      LEFT JOIN \`references\` r ON rr.reference_id = r.id
      WHERE UPPER(TRIM(COALESCE(rr.payment_mode, 'CASH'))) = 'CASH'
        AND rr.amount > 0
        AND NOT EXISTS (
          SELECT 1 FROM accounting_vouchers av
          WHERE av.source_module = 'REFERENCE_REDEMPTION' AND av.source_id = rr.id
        )
    `);

    // Mark pre-existing historical CHEQUE rows as CLEARED so past bank balances stay accurate
    await db.query(`
      UPDATE accounting_vouchers
      SET cheque_status = 'CLEARED',
          cheque_date = COALESCE(cheque_date, voucher_date),
          clearing_date = COALESCE(clearing_date, voucher_date)
      WHERE payment_mode = 'CHEQUE' AND cheque_status IS NULL
    `);
    await db.query(`
      UPDATE sales_payments
      SET cheque_status = 'CLEARED',
          cheque_date = COALESCE(cheque_date, DATE(payment_date)),
          clearing_date = COALESCE(clearing_date, DATE(payment_date))
      WHERE UPPER(TRIM(payment_mode)) = 'CHEQUE' AND cheque_status IS NULL
    `);
    await db.query(`
      UPDATE supplier_payments
      SET cheque_status = 'CLEARED',
          cheque_date = COALESCE(cheque_date, DATE(payment_date)),
          clearing_date = COALESCE(clearing_date, DATE(payment_date))
      WHERE UPPER(TRIM(method)) = 'CHEQUE' AND cheque_status IS NULL
    `);

    await db.query(`
      INSERT INTO settings (\`group\`, \`key\`, \`value\`)
      VALUES ('accounting', 'accounting_cash_cheque_backfill_v1', 'DONE')
      ON DUPLICATE KEY UPDATE \`value\` = 'DONE'
    `);
  });

  // 13. Customer default_reference_id tracking & backfill from latest sale with reference
  await runSafe("customers.default_reference_id", () =>
    ensureColumn("customers", "default_reference_id", "default_reference_id VARCHAR(36) DEFAULT NULL AFTER opening_balance"),
  );
  await runSafe("customers.default_reference_backfill_v1", async () => {
    const [flagRows] = await db.query(
      "SELECT `value` FROM settings WHERE `key` = 'customers_default_reference_backfill_v1' LIMIT 1",
    );
    if (flagRows.length > 0 && flagRows[0].value === "DONE") {
      return;
    }

    await db.query(`
      UPDATE customers c
      SET c.default_reference_id = (
        SELECT s.reference_id
        FROM sales s
        WHERE s.customer_id = c.id
          AND s.reference_id IS NOT NULL
          AND TRIM(s.reference_id) != ''
        ORDER BY s.sale_date DESC, s.created_at DESC
        LIMIT 1
      )
      WHERE c.default_reference_id IS NULL
    `);

    await db.query(`
      INSERT INTO settings (\`group\`, \`key\`, \`value\`)
      VALUES ('customers', 'customers_default_reference_backfill_v1', 'DONE')
      ON DUPLICATE KEY UPDATE \`value\` = 'DONE'
    `);
  });

  console.log("[Migration] All schema checks completed successfully.");
};
