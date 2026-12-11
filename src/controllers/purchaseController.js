import Purchase, {
  PAYMENT_METHODS,
} from "../models/Purchase.js";
import Supplier from "../models/Supplier.js";

import {
  InventoryError,
  applyStock,
  buildItems,
  checkPayment,
  errorStatus,
  escapeRegex,
  getCompanyId,
  isValidDate,
  isValidId,
  nextInvoiceNumber,
  reverseStock,
  round2,
  runInTransaction,
  todayString,
} from "../utils/inventory.js";

const fail = (res, error, fallback) => {
  console.error(fallback, error);

  return res.status(errorStatus(error)).json({
    success: false,
    message: error.message || fallback,
  });
};

const readCommon = async (body, companyId) => {
  const purchaseDate = body.purchaseDate || todayString();

  if (!isValidDate(purchaseDate)) {
    throw new InventoryError("Purchase date must use YYYY-MM-DD", 400);
  }

  let supplierId = body.supplierId || null;
  let supplierName = String(body.supplierName || "").trim();

  if (supplierId) {
    if (!isValidId(supplierId)) {
      throw new InventoryError("Invalid supplier", 400);
    }

    const supplier = await Supplier.findOne({ _id: supplierId, companyId });

    if (!supplier) throw new InventoryError("Supplier not found", 404);

    supplierName = supplier.name;
  } else {
    supplierId = null;
  }

  if (!supplierName) {
    throw new InventoryError("Supplier name is required", 400);
  }

  const paymentMethod = PAYMENT_METHODS.includes(body.paymentMethod)
    ? body.paymentMethod
    : "Cash";

  return {
    supplierId,
    supplierName,
    purchaseDate,
    paymentMethod,
    notes: String(body.notes || "").trim(),
  };
};

// Retry on a rare duplicate invoice number.
const savePurchase = async (work) => {
  let lastError;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await runInTransaction(work);
    } catch (error) {
      lastError = error;

      if (error.code !== 11000) throw error;
    }
  }

  throw lastError;
};

// =====================================================
// POST /api/v1/purchases
// =====================================================

export const createPurchase = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const common = await readCommon(req.body, companyId);

    const purchase = await savePurchase(async (session) => {
      const built = await buildItems({
        companyId,
        items: req.body.items,
        session,
      });

      const payment = checkPayment({
        paidAmount: req.body.paidAmount,
        grandTotal: built.grandTotal,
      });

      const invoiceNumber = await nextInvoiceNumber({
        companyId,
        prefix: "PUR",
        date: common.purchaseDate,
        model: Purchase,
        session,
      });

      const [created] = await Purchase.create(
        [
          {
            companyId,
            invoiceNumber,
            ...common,
            items: built.items,
            subtotal: built.subtotal,
            discountTotal: built.discountTotal,
            gstTotal: built.gstTotal,
            grandTotal: built.grandTotal,
            ...payment,
            createdBy: req.user?._id || null,
          },
        ],
        session ? { session } : {}
      );

      for (const item of built.items) {
        await applyStock({
          companyId,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          type: "PURCHASE",
          quantity: item.quantity,
          referenceType: "PURCHASE",
          referenceId: created._id,
          referenceNumber: invoiceNumber,
          date: common.purchaseDate,
          note: `Purchase from ${common.supplierName}`,
          userId: req.user?._id,
          session,
        });
      }

      return created;
    });

    return res.status(201).json({
      success: true,
      message: "Purchase saved and stock increased",
      purchase,
    });
  } catch (error) {
    return fail(res, error, "Unable to create purchase");
  }
};

// =====================================================
// GET /api/v1/purchases
// =====================================================

export const getPurchases = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      search,
      supplierId,
      paymentStatus,
      from,
      to,
      page = 1,
      limit = 10,
    } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

    const filter = { companyId };

    if (search && String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");

      filter.$or = [{ invoiceNumber: pattern }, { supplierName: pattern }];
    }

    if (supplierId && isValidId(supplierId)) filter.supplierId = supplierId;

    if (["Paid", "Partial", "Unpaid"].includes(paymentStatus)) {
      filter.paymentStatus = paymentStatus;
    }

    if (from || to) {
      if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
        return res.status(400).json({
          success: false,
          message: "Dates must use YYYY-MM-DD",
        });
      }

      filter.purchaseDate = {};

      if (from) filter.purchaseDate.$gte = from;
      if (to) filter.purchaseDate.$lte = to;
    }

    const [purchases, totalRecords, summary] = await Promise.all([
      Purchase.find(filter)
        .select("-items")
        .sort({ purchaseDate: -1, createdAt: -1 })
        .skip((currentPage - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      Purchase.countDocuments(filter),

      Purchase.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            grandTotal: { $sum: "$grandTotal" },
            paidAmount: { $sum: "$paidAmount" },
            balanceAmount: { $sum: "$balanceAmount" },
          },
        },
      ]),
    ]);

    const totalPages = Math.ceil(totalRecords / pageLimit);

    return res.status(200).json({
      success: true,
      count: purchases.length,
      pagination: {
        totalRecords,
        currentPage,
        totalPages,
        pageLimit,
        hasNextPage: currentPage < totalPages,
        hasPrevPage: currentPage > 1,
      },
      summary: summary[0] || {
        grandTotal: 0,
        paidAmount: 0,
        balanceAmount: 0,
      },
      purchases,
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch purchases");
  }
};

// =====================================================
// GET /api/v1/purchases/:id
// =====================================================

export const getPurchaseById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid purchase ID",
      });
    }

    const purchase = await Purchase.findOne({
      _id: req.params.id,
      companyId,
    }).lean();

    if (!purchase) {
      return res.status(404).json({
        success: false,
        message: "Purchase not found",
      });
    }

    return res.status(200).json({ success: true, purchase });
  } catch (error) {
    return fail(res, error, "Unable to fetch purchase");
  }
};

// =====================================================
// PUT /api/v1/purchases/:id
// Reverse the old stock movement, then apply the new one.
// =====================================================

export const updatePurchase = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid purchase ID",
      });
    }

    const existing = await Purchase.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Purchase not found",
      });
    }

    const common = await readCommon(
      {
        ...existing.toObject(),
        ...req.body,
        purchaseDate: req.body.purchaseDate || existing.purchaseDate,
      },
      companyId
    );

    const purchase = await runInTransaction(async (session) => {
      await reverseStock({
        companyId,
        referenceType: "PURCHASE",
        referenceId: existing._id,
        session,
      });

      const built = await buildItems({
        companyId,
        items: req.body.items || existing.items,
        session,
      });

      const payment = checkPayment({
        paidAmount:
          req.body.paidAmount === undefined
            ? existing.paidAmount
            : req.body.paidAmount,
        grandTotal: built.grandTotal,
      });

      existing.set({
        ...common,
        items: built.items,
        subtotal: built.subtotal,
        discountTotal: built.discountTotal,
        gstTotal: built.gstTotal,
        grandTotal: built.grandTotal,
        ...payment,
        updatedBy: req.user?._id || null,
      });

      if (session) existing.$session(session);

      await existing.save();

      for (const item of built.items) {
        await applyStock({
          companyId,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          type: "PURCHASE",
          quantity: item.quantity,
          referenceType: "PURCHASE",
          referenceId: existing._id,
          referenceNumber: existing.invoiceNumber,
          date: common.purchaseDate,
          note: `Purchase from ${common.supplierName}`,
          userId: req.user?._id,
          session,
        });
      }

      return existing;
    });

    return res.status(200).json({
      success: true,
      message: "Purchase updated and stock corrected",
      purchase,
    });
  } catch (error) {
    return fail(res, error, "Unable to update purchase");
  }
};

// =====================================================
// DELETE /api/v1/purchases/:id
// =====================================================

export const deletePurchase = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid purchase ID",
      });
    }

    const purchase = await Purchase.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!purchase) {
      return res.status(404).json({
        success: false,
        message: "Purchase not found",
      });
    }

    await runInTransaction(async (session) => {
      await reverseStock({
        companyId,
        referenceType: "PURCHASE",
        referenceId: purchase._id,
        session,
      });

      const deleteQuery = Purchase.deleteOne({
        _id: purchase._id,
        companyId,
      });

      if (session) deleteQuery.session(session);

      await deleteQuery;
    });

    return res.status(200).json({
      success: true,
      message: "Purchase deleted and stock corrected",
    });
  } catch (error) {
    return fail(res, error, "Unable to delete purchase");
  }
};
