const { pool } = require('../../config/db');

// ─── Tool implementations (read-only DB queries) ──────────────────────────
// Each tool returns plain JSON the model can read. Keep payloads small —
// the model includes them in its context for the next turn.

async function searchCustomer({ query }) {
  if (!query || !query.trim()) return { matches: [] };
  const pattern = `%${query.trim()}%`;
  const { rows } = await pool.query(
    `SELECT id, name, business_name, phone, type,
            outstanding_balance, city
     FROM customers
     WHERE is_active = true
       AND (name ILIKE $1 OR business_name ILIKE $1 OR phone ILIKE $1)
     ORDER BY
       CASE WHEN phone = $2 THEN 0 ELSE 1 END,
       outstanding_balance DESC
     LIMIT 8`,
    [pattern, query.trim()],
  );
  return {
    matches: rows.map((r) => ({
      id: r.id,
      name: r.name,
      business_name: r.business_name,
      phone: r.phone,
      type: r.type,
      city: r.city,
      outstanding_balance: parseFloat(r.outstanding_balance),
    })),
  };
}

async function getCustomerDues({ customer_id }) {
  const { rows: customer } = await pool.query(
    `SELECT id, name, business_name, phone, outstanding_balance
     FROM customers WHERE id = $1 AND is_active = true`,
    [customer_id],
  );
  if (customer.length === 0) return { error: 'Customer not found' };

  const { rows: invoices } = await pool.query(
    `SELECT id, invoice_no, date, due_date, grand_total, amount_paid, balance_due, status,
            CASE WHEN due_date IS NOT NULL AND due_date < CURRENT_DATE
                 THEN (CURRENT_DATE - due_date)
                 ELSE 0 END AS days_overdue
     FROM invoices
     WHERE customer_id = $1 AND balance_due > 0
     ORDER BY due_date ASC NULLS LAST, date ASC
     LIMIT 20`,
    [customer_id],
  );

  return {
    customer: {
      id: customer[0].id,
      name: customer[0].name,
      business_name: customer[0].business_name,
      phone: customer[0].phone,
      outstanding_balance: parseFloat(customer[0].outstanding_balance),
    },
    pending_invoices: invoices.map((r) => ({
      invoice_no: r.invoice_no,
      date: r.date,
      due_date: r.due_date,
      grand_total: parseFloat(r.grand_total),
      amount_paid: parseFloat(r.amount_paid),
      balance_due: parseFloat(r.balance_due),
      days_overdue: parseInt(r.days_overdue, 10),
      status: r.status,
    })),
  };
}

async function getCustomerLedger({ customer_id, limit = 10 }) {
  const { rows: customer } = await pool.query(
    `SELECT id, name, outstanding_balance FROM customers WHERE id = $1 AND is_active = true`,
    [customer_id],
  );
  if (customer.length === 0) return { error: 'Customer not found' };

  const { rows } = await pool.query(
    `SELECT date, entry_type, reference_id, reference_type,
            debit, credit, balance, description
     FROM customer_ledger
     WHERE customer_id = $1
     ORDER BY date DESC, id DESC
     LIMIT $2`,
    [customer_id, Math.min(limit, 30)],
  );

  return {
    customer: {
      id: customer[0].id,
      name: customer[0].name,
      outstanding_balance: parseFloat(customer[0].outstanding_balance),
    },
    entries: rows.map((r) => ({
      date: r.date,
      type: r.entry_type,
      ref_no: r.reference_id,
      debit: parseFloat(r.debit),
      credit: parseFloat(r.credit),
      balance: parseFloat(r.balance),
      description: r.description,
    })),
  };
}

async function listOverdueInvoices({ limit = 10 }) {
  const { rows } = await pool.query(
    `SELECT i.id, i.invoice_no, i.date, i.due_date, i.balance_due,
            (CURRENT_DATE - i.due_date) AS days_overdue,
            c.name AS customer_name, c.phone AS customer_phone
     FROM invoices i
     LEFT JOIN customers c ON c.id = i.customer_id
     WHERE i.balance_due > 0
       AND i.due_date IS NOT NULL
       AND i.due_date < CURRENT_DATE
     ORDER BY i.due_date ASC
     LIMIT $1`,
    [Math.min(limit, 30)],
  );

  return {
    invoices: rows.map((r) => ({
      invoice_no: r.invoice_no,
      customer_name: r.customer_name || 'Walk-in',
      customer_phone: r.customer_phone,
      date: r.date,
      due_date: r.due_date,
      balance_due: parseFloat(r.balance_due),
      days_overdue: parseInt(r.days_overdue, 10),
    })),
  };
}

async function getTodaySummary() {
  const { rows } = await pool.query(`
    SELECT
      (SELECT COALESCE(SUM(grand_total), 0) FROM invoices WHERE date = CURRENT_DATE) AS today_sales,
      (SELECT COUNT(*) FROM invoices WHERE date = CURRENT_DATE) AS today_invoice_count,
      (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE payment_date = CURRENT_DATE) AS today_collections,
      (SELECT COUNT(*) FROM payments WHERE payment_date = CURRENT_DATE) AS today_payment_count,
      (SELECT COALESCE(SUM(profit_amount), 0) FROM invoices WHERE date = CURRENT_DATE) AS today_profit,
      (SELECT COALESCE(SUM(outstanding_balance), 0) FROM customers WHERE is_active = true) AS total_outstanding
  `);
  const r = rows[0];
  return {
    date: new Date().toISOString().slice(0, 10),
    today_sales: parseFloat(r.today_sales),
    today_invoice_count: parseInt(r.today_invoice_count, 10),
    today_collections: parseFloat(r.today_collections),
    today_payment_count: parseInt(r.today_payment_count, 10),
    today_profit: parseFloat(r.today_profit),
    total_outstanding: parseFloat(r.total_outstanding),
  };
}

async function getSalesSummary({ date_from, date_to }) {
  const { rows } = await pool.query(
    `SELECT
       COALESCE(SUM(grand_total), 0) AS total_sales,
       COALESCE(SUM(profit_amount), 0) AS total_profit,
       COALESCE(SUM(gst_total), 0) AS total_gst,
       COUNT(*)::INTEGER AS invoice_count
     FROM invoices
     WHERE date BETWEEN $1::date AND $2::date`,
    [date_from, date_to],
  );
  const r = rows[0];
  return {
    date_from,
    date_to,
    total_sales: parseFloat(r.total_sales),
    total_profit: parseFloat(r.total_profit),
    total_gst: parseFloat(r.total_gst),
    invoice_count: parseInt(r.invoice_count, 10),
  };
}

async function searchProduct({ query }) {
  if (!query || !query.trim()) return { matches: [] };
  const pattern = `%${query.trim()}%`;
  const { rows } = await pool.query(
    `SELECT id, name, sku, barcode, unit, mrp, wholesale_price,
            current_stock, min_stock, gst_rate
     FROM products
     WHERE is_active = true
       AND (name ILIKE $1 OR sku ILIKE $1 OR barcode = $2)
     ORDER BY name ASC
     LIMIT 8`,
    [pattern, query.trim()],
  );
  return {
    matches: rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: r.sku,
      barcode: r.barcode,
      unit: r.unit,
      mrp: parseFloat(r.mrp),
      wholesale_price: parseFloat(r.wholesale_price),
      current_stock: parseFloat(r.current_stock),
      min_stock: parseFloat(r.min_stock),
      gst_rate: parseFloat(r.gst_rate),
      stock_status:
        parseFloat(r.current_stock) === 0
          ? 'out_of_stock'
          : parseFloat(r.current_stock) <= parseFloat(r.min_stock)
          ? 'low_stock'
          : 'in_stock',
    })),
  };
}

async function getProductStock({ product_id }) {
  const { rows } = await pool.query(
    `SELECT id, name, sku, unit, current_stock, min_stock, mrp, wholesale_price, purchase_price
     FROM products WHERE id = $1 AND is_active = true`,
    [product_id],
  );
  if (rows.length === 0) return { error: 'Product not found' };
  const p = rows[0];

  const { rows: conversions } = await pool.query(
    `SELECT alt_unit, conversion_value
     FROM product_unit_conversions WHERE product_id = $1`,
    [product_id],
  );

  return {
    id: p.id,
    name: p.name,
    sku: p.sku,
    unit: p.unit,
    current_stock: parseFloat(p.current_stock),
    min_stock: parseFloat(p.min_stock),
    mrp: parseFloat(p.mrp),
    wholesale_price: parseFloat(p.wholesale_price),
    purchase_price: parseFloat(p.purchase_price),
    conversions: conversions.map((c) => ({
      alt_unit: c.alt_unit,
      conversion_value: parseFloat(c.conversion_value),
    })),
  };
}

async function listLowStock({ limit = 15 }) {
  const { rows } = await pool.query(
    `SELECT id, name, sku, unit, current_stock, min_stock
     FROM products
     WHERE is_active = true
       AND current_stock <= min_stock
     ORDER BY (current_stock / NULLIF(min_stock, 0)) ASC NULLS FIRST,
              current_stock ASC
     LIMIT $1`,
    [Math.min(limit, 30)],
  );
  return {
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: r.sku,
      unit: r.unit,
      current_stock: parseFloat(r.current_stock),
      min_stock: parseFloat(r.min_stock),
    })),
  };
}

async function getInvoiceDetails({ invoice_no }) {
  const { rows } = await pool.query(
    `SELECT i.id, i.invoice_no, i.date, i.due_date, i.bill_type, i.status,
            i.subtotal, i.discount_total, i.taxable_total, i.gst_total,
            i.grand_total, i.amount_paid, i.balance_due,
            c.name AS customer_name, c.phone AS customer_phone
     FROM invoices i
     LEFT JOIN customers c ON c.id = i.customer_id
     WHERE i.invoice_no = $1`,
    [invoice_no],
  );
  if (rows.length === 0) return { error: 'Invoice not found' };
  const i = rows[0];

  const { rows: items } = await pool.query(
    `SELECT product_name, qty, alt_qty, alt_unit, unit, rate,
            discount_pct, gst_pct, line_total
     FROM invoice_items
     WHERE invoice_id = $1
     ORDER BY id ASC`,
    [i.id],
  );

  return {
    invoice_no: i.invoice_no,
    date: i.date,
    due_date: i.due_date,
    bill_type: i.bill_type,
    status: i.status,
    customer_name: i.customer_name || 'Walk-in',
    customer_phone: i.customer_phone,
    subtotal: parseFloat(i.subtotal),
    discount_total: parseFloat(i.discount_total),
    gst_total: parseFloat(i.gst_total),
    grand_total: parseFloat(i.grand_total),
    amount_paid: parseFloat(i.amount_paid),
    balance_due: parseFloat(i.balance_due),
    items: items.map((it) => ({
      product: it.product_name,
      qty: parseFloat(it.qty),
      alt_qty: it.alt_qty ? parseFloat(it.alt_qty) : null,
      alt_unit: it.alt_unit,
      unit: it.unit,
      rate: parseFloat(it.rate),
      discount_pct: parseFloat(it.discount_pct),
      gst_pct: parseFloat(it.gst_pct),
      line_total: parseFloat(it.line_total),
    })),
  };
}

async function getTopCustomers({ metric = 'sales', limit = 5, days = 30 }) {
  if (metric === 'dues') {
    const { rows } = await pool.query(
      `SELECT id, name, business_name, phone, outstanding_balance
       FROM customers
       WHERE is_active = true AND outstanding_balance > 0
       ORDER BY outstanding_balance DESC
       LIMIT $1`,
      [Math.min(limit, 20)],
    );
    return {
      metric: 'dues',
      customers: rows.map((r) => ({
        id: r.id,
        name: r.name,
        business_name: r.business_name,
        phone: r.phone,
        outstanding_balance: parseFloat(r.outstanding_balance),
      })),
    };
  }

  // metric = 'sales' — top customers by sales in last N days
  const { rows } = await pool.query(
    `SELECT c.id, c.name, c.business_name, c.phone,
            COALESCE(SUM(i.grand_total), 0) AS total_sales,
            COUNT(i.id)::INTEGER AS invoice_count
     FROM customers c
     JOIN invoices i ON i.customer_id = c.id
     WHERE c.is_active = true
       AND i.date >= CURRENT_DATE - ($1::int || ' days')::interval
     GROUP BY c.id
     ORDER BY total_sales DESC
     LIMIT $2`,
    [days, Math.min(limit, 20)],
  );

  return {
    metric: 'sales',
    days,
    customers: rows.map((r) => ({
      id: r.id,
      name: r.name,
      business_name: r.business_name,
      phone: r.phone,
      total_sales: parseFloat(r.total_sales),
      invoice_count: parseInt(r.invoice_count, 10),
    })),
  };
}

async function getPaymentSummary({ date_from, date_to }) {
  const { rows } = await pool.query(
    `SELECT mode,
            COALESCE(SUM(amount), 0) AS total,
            COUNT(*)::INTEGER AS txn_count
     FROM payments
     WHERE payment_date BETWEEN $1::date AND $2::date
     GROUP BY mode
     ORDER BY total DESC`,
    [date_from, date_to],
  );

  return {
    date_from,
    date_to,
    by_mode: rows.map((r) => ({
      mode: r.mode,
      total: parseFloat(r.total),
      txn_count: parseInt(r.txn_count, 10),
    })),
    grand_total: rows.reduce((sum, r) => sum + parseFloat(r.total), 0),
  };
}

// ─── Tool registry: name → executor ─────────────────────────────────────
const executors = {
  search_customer: searchCustomer,
  get_customer_dues: getCustomerDues,
  get_customer_ledger: getCustomerLedger,
  list_overdue_invoices: listOverdueInvoices,
  get_today_summary: getTodaySummary,
  get_sales_summary: getSalesSummary,
  search_product: searchProduct,
  get_product_stock: getProductStock,
  list_low_stock: listLowStock,
  get_invoice_details: getInvoiceDetails,
  get_top_customers: getTopCustomers,
  get_payment_summary: getPaymentSummary,
};

// ─── Tool schemas (sent to OpenAI for function calling) ─────────────────
const toolSchemas = [
  {
    type: 'function',
    function: {
      name: 'search_customer',
      description:
        'Find customers by name, business name, or phone number. Use this first when user mentions a customer by name. Returns up to 8 matches.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Name, business, or phone substring' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_customer_dues',
      description:
        'Get outstanding balance and pending invoices for a specific customer (with due dates and days overdue). Call search_customer first to get the customer_id.',
      parameters: {
        type: 'object',
        properties: {
          customer_id: { type: 'integer', description: 'Customer ID from search_customer' },
        },
        required: ['customer_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_customer_ledger',
      description:
        'Get recent ledger transactions (invoices + payments) for a customer. Use to answer questions like "show ramesh ka khata" or "last transactions".',
      parameters: {
        type: 'object',
        properties: {
          customer_id: { type: 'integer' },
          limit: { type: 'integer', description: 'Default 10, max 30' },
        },
        required: ['customer_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_overdue_invoices',
      description:
        'List invoices past their due date with balance still pending. Useful for "kaun overdue hai" or "who owes the most past due".',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'integer', description: 'Default 10, max 30' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_today_summary',
      description:
        "Today's totals: sales, collections, profit, invoice count, total outstanding across all customers. Use for 'aaj ka business kaisa hai' style questions.",
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_sales_summary',
      description:
        'Sales totals for any date range (sales, profit, GST, invoice count). Format dates as YYYY-MM-DD.',
      parameters: {
        type: 'object',
        properties: {
          date_from: { type: 'string', description: 'YYYY-MM-DD' },
          date_to: { type: 'string', description: 'YYYY-MM-DD' },
        },
        required: ['date_from', 'date_to'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_product',
      description:
        'Find products by name, SKU, or barcode. Returns stock, MRP, wholesale price, GST rate.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_product_stock',
      description:
        'Get detailed stock + pricing info for a single product (including unit conversions). Call search_product first to get product_id.',
      parameters: {
        type: 'object',
        properties: { product_id: { type: 'integer' } },
        required: ['product_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_low_stock',
      description:
        'List products at or below their minimum stock level. Sorted by most urgent first.',
      parameters: {
        type: 'object',
        properties: { limit: { type: 'integer', description: 'Default 15, max 30' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_invoice_details',
      description:
        'Get full details of a single invoice by invoice number (e.g., "RETAIL-2026-00045").',
      parameters: {
        type: 'object',
        properties: { invoice_no: { type: 'string' } },
        required: ['invoice_no'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_top_customers',
      description:
        "Top customers by sales (last N days) or by outstanding dues. Use 'sales' for top buyers, 'dues' for who owes the most.",
      parameters: {
        type: 'object',
        properties: {
          metric: { type: 'string', enum: ['sales', 'dues'] },
          limit: { type: 'integer', description: 'Default 5, max 20' },
          days: { type: 'integer', description: 'Lookback days for sales metric (default 30)' },
        },
        required: ['metric'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_payment_summary',
      description:
        'Payment collections grouped by mode (cash/UPI/bank/cheque) over a date range.',
      parameters: {
        type: 'object',
        properties: {
          date_from: { type: 'string', description: 'YYYY-MM-DD' },
          date_to: { type: 'string', description: 'YYYY-MM-DD' },
        },
        required: ['date_from', 'date_to'],
      },
    },
  },
];

async function executeTool(name, args) {
  const fn = executors[name];
  if (!fn) return { error: `Unknown tool: ${name}` };
  try {
    return await fn(args || {});
  } catch (err) {
    console.error(`[AI tool ${name}] error:`, err.message);
    return { error: err.message };
  }
}

module.exports = { toolSchemas, executeTool };
