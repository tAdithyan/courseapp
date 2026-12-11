import mongoose from "mongoose";

import Product from "../models/Product.js";
import StockTransaction from "../models/StockTransaction.js";

// =====================================================
// SHARED HELPERS FOR PRODUCT, PURCHASE, SALES AND STOCK
// =====================================================

export const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export const getCompanyId = (req) => req.companyId || req.user?.companyId;

export const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

export const todayString = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${date.getFullYear()}-${month}-${day}`;
};

export const isValidDate = (value) => {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

export const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const toNumber = (value, fallback = 0) => {
  if (value === "" || value === null || value === undefined) return fallback;

  const number = Number(value);

  return Number.isFinite(number) ? number : NaN;
};

export const paymentStatusFor = (paidAmount, grandTotal) => {
  if (grandTotal <= 0 || paidAmount >= grandTotal) return "Paid";
  if (paidAmount <= 0) return "Unpaid";

  return "Partial";
};

export const errorStatus = (error) => error.statusCode || 500;

export class InventoryError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

// =====================================================
// TRANSACTIONS
// A local MongoDB without a replica set cannot run
// transactions. In that case the work runs without one.
// =====================================================

const isTransactionUnsupported = (error) =>
  error?.code === 20 ||
  error?.code === 263 ||
  /Transaction numbers are only allowed/i.test(error?.message || "") ||
  /replica set/i.test(error?.message || "") ||
  /not supported/i.test(error?.message || "");

export const runInTransaction = async (work) => {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      result = await work(session);
    });

    return result;
  } catch (error) {
    if (!isTransactionUnsupported(error)) throw error;

    return work(null);
  } finally {
    await session.endSession();
  }
};

// =====================================================
// STOCK
// =====================================================

const adjustProductStock = async ({ productId, companyId, delta, session }) => {
  if (!delta) return null;

  const filter = { _id: productId, companyId };

  if (delta < 0) filter.availableStock = { $gte: Math.abs(delta) };

  const query = Product.findOneAndUpdate(
    filter,
    { $inc: { availableStock: delta } },
    { new: true }
  );

  if (session) query.session(session);

  const updated = await query;

  if (updated) return updated;

  const findQuery = Product.findOne({ _id: productId, companyId });

  if (session) findQuery.session(session);

  const product = await findQuery.lean();

  if (!product) {
    throw new InventoryError("Product not found in this company", 404);
  }

  throw new InventoryError(
    `Not enough stock for ${product.name}. Available: ${product.availableStock} ${product.unit}`,
    400
  );
};

// Apply a signed stock change and write one stock transaction.
export const applyStock = async ({
  companyId,
  productId,
  productName,
  sku,
  type,
  quantity,
  referenceType,
  referenceId,
  referenceNumber,
  date,
  note,
  userId,
  session,
}) => {
  const delta = round2(quantity);

  if (!delta) return null;

  const product = await adjustProductStock({
    productId,
    companyId,
    delta,
    session,
  });

  await StockTransaction.create(
    [
      {
        companyId,
        productId,
        productName: productName || product?.name || "",
        sku: sku || product?.sku || "",
        type,
        quantity: delta,
        balanceAfter: product?.availableStock ?? 0,
        referenceType: referenceType || "",
        referenceId: referenceId || null,
        referenceNumber: referenceNumber || "",
        date: date || todayString(),
        note: note || "",
        createdBy: userId || null,
      },
    ],
    session ? { session } : {}
  );

  return product;
};

// Remove the stock effect of a purchase or sale before an edit or delete.
export const reverseStock = async ({
  companyId,
  referenceType,
  referenceId,
  reason,
  session,
}) => {
  const query = StockTransaction.find({
    companyId,
    referenceType,
    referenceId,
  });

  if (session) query.session(session);

  const rows = await query.lean();

  const deltas = new Map();

  rows.forEach((row) => {
    const key = String(row.productId);
    deltas.set(key, (deltas.get(key) || 0) - Number(row.quantity || 0));
  });

  for (const [productId, delta] of deltas) {
    if (!delta) continue;

    await adjustProductStock({
      productId,
      companyId,
      delta,
      session,
    });
  }

  const deleteQuery = StockTransaction.deleteMany({
    companyId,
    referenceType,
    referenceId,
  });

  if (session) deleteQuery.session(session);

  await deleteQuery;

  return rows.length;
};

// =====================================================
// INVOICE NUMBERS
// =====================================================

export const nextInvoiceNumber = async ({
  companyId,
  prefix,
  date,
  model,
  session,
}) => {
  const base = `${prefix}-${String(date || todayString()).replace(/-/g, "")}`;

  const lastQuery = model
    .findOne({
      companyId,
      invoiceNumber: new RegExp(`^${escapeRegex(base)}-`),
    })
    .sort({ invoiceNumber: -1 });

  if (session) lastQuery.session(session);

  const last = await lastQuery.lean();

  let sequence = 1;

  if (last?.invoiceNumber) {
    const parsed = Number(last.invoiceNumber.split("-").pop());

    if (Number.isFinite(parsed)) sequence = parsed + 1;
  }

  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = `${base}-${String(sequence).padStart(4, "0")}`;

    const existsQuery = model.exists({
      companyId,
      invoiceNumber: candidate,
    });

    if (session) existsQuery.session(session);

    const exists = await existsQuery;

    if (!exists) return candidate;

    sequence++;
  }

  throw new InventoryError("Unable to create an invoice number", 500);
};

// =====================================================
// LINE ITEMS AND TOTALS
// =====================================================

export const buildItems = async ({ companyId, items, session }) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new InventoryError("At least one product is required", 400);
  }

  if (items.length > 100) {
    throw new InventoryError("A bill can hold at most 100 products", 400);
  }

  const seen = new Set();

  const result = [];

  for (const item of items) {
    if (!item?.productId || !isValidId(item.productId)) {
      throw new InventoryError("Every line needs a valid product", 400);
    }

    if (seen.has(String(item.productId))) {
      throw new InventoryError(
        "A product appears more than once. Use one line per product.",
        400
      );
    }

    seen.add(String(item.productId));

    const productQuery = Product.findOne({
      _id: item.productId,
      companyId,
    });

    if (session) productQuery.session(session);

    const product = await productQuery.lean();

    if (!product) {
      throw new InventoryError("A selected product does not exist", 404);
    }

    const quantity = toNumber(item.quantity);
    const rate = toNumber(item.rate, product.purchaseRate);
    const discount = toNumber(item.discount, 0);
    const gstPercentage =
      item.gstPercentage === undefined
        ? Number(product.gstPercentage || 0)
        : toNumber(item.gstPercentage, 0);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new InventoryError(
        `Quantity of ${product.name} must be more than zero`,
        400
      );
    }

    if (!Number.isFinite(rate) || rate < 0) {
      throw new InventoryError(
        `Rate of ${product.name} must be zero or more`,
        400
      );
    }

    if (!Number.isFinite(discount) || discount < 0) {
      throw new InventoryError(
        `Discount of ${product.name} must be zero or more`,
        400
      );
    }

    if (!Number.isFinite(gstPercentage) || gstPercentage < 0 || gstPercentage > 100) {
      throw new InventoryError("GST must be between 0 and 100", 400);
    }

    const gross = round2(quantity * rate);

    if (discount > gross) {
      throw new InventoryError(
        `Discount of ${product.name} is more than its line amount`,
        400
      );
    }

    const taxable = round2(gross - discount);
    const gstAmount = round2((taxable * gstPercentage) / 100);

    result.push({
      productId: product._id,
      productName: product.name,
      sku: product.sku,
      unit: product.unit,
      quantity: round2(quantity),
      rate: round2(rate),
      discount: round2(discount),
      gstPercentage: round2(gstPercentage),
      gstAmount,
      total: round2(taxable + gstAmount),
    });
  }

  const subtotal = round2(
    result.reduce((sum, item) => sum + item.quantity * item.rate, 0)
  );

  const discountTotal = round2(
    result.reduce((sum, item) => sum + item.discount, 0)
  );

  const gstTotal = round2(result.reduce((sum, item) => sum + item.gstAmount, 0));

  const grandTotal = round2(subtotal - discountTotal + gstTotal);

  return { items: result, subtotal, discountTotal, gstTotal, grandTotal };
};

export const checkPayment = ({ paidAmount, grandTotal }) => {
  const paid = toNumber(paidAmount, 0);

  if (!Number.isFinite(paid) || paid < 0) {
    throw new InventoryError("Paid amount must be zero or more", 400);
  }

  if (paid > grandTotal + 0.01) {
    throw new InventoryError(
      "Paid amount cannot be more than the grand total",
      400
    );
  }

  return {
    paidAmount: round2(paid),
    balanceAmount: round2(Math.max(grandTotal - paid, 0)),
    paymentStatus: paymentStatusFor(paid, grandTotal),
  };
};
