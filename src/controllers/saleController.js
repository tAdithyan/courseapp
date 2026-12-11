import Sale, { SALE_PAYMENT_METHODS } from "../models/Sale.js";
import Customer from "../models/Customer.js";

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
  const salesDate = body.salesDate || todayString();

  if (!isValidDate(salesDate)) {
    throw new InventoryError("Sales date must use YYYY-MM-DD", 400);
  }

  let customerId = body.customerId || null;
  let customerName = String(body.customerName || "").trim();

  if (customerId) {
    if (!isValidId(customerId)) {
      throw new InventoryError("Invalid customer", 400);
    }

    const customer = await Customer.findOne({ _id: customerId, companyId });

    if (!customer) throw new InventoryError("Customer not found", 404);

    customerName = customer.name;
  } else {
    customerId = null;
  }

  if (!customerName) {
    throw new InventoryError("Customer name is required", 400);
  }

  const paymentMethod = SALE_PAYMENT_METHODS.includes(body.paymentMethod)
    ? body.paymentMethod
    : "Cash";

  return {
    customerId,
    customerName,
    salesDate,
    paymentMethod,
    notes: String(body.notes || "").trim(),
  };
};

const saveSale = async (work) => {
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
// POST /api/v1/sales
// =====================================================

export const createSale = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const common = await readCommon(req.body, companyId);

    const sale = await saveSale(async (session) => {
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
        prefix: "SAL",
        date: common.salesDate,
        model: Sale,
        session,
      });

      const [created] = await Sale.create(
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
          type: "SALE",
          quantity: -Math.abs(item.quantity),
          referenceType: "SALE",
          referenceId: created._id,
          referenceNumber: invoiceNumber,
          date: common.salesDate,
          note: `Sale to ${common.customerName}`,
          userId: req.user?._id,
          session,
        });
      }

      return created;
    });

    return res.status(201).json({
      success: true,
      message: "Sale saved and stock reduced",
      sale,
    });
  } catch (error) {
    return fail(res, error, "Unable to create sale");
  }
};

// =====================================================
// GET /api/v1/sales
// =====================================================

export const getSales = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      search,
      customerId,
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

      filter.$or = [{ invoiceNumber: pattern }, { customerName: pattern }];
    }

    if (customerId && isValidId(customerId)) filter.customerId = customerId;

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

      filter.salesDate = {};

      if (from) filter.salesDate.$gte = from;
      if (to) filter.salesDate.$lte = to;
    }

    const [sales, totalRecords, summary] = await Promise.all([
      Sale.find(filter)
        .select("-items")
        .sort({ salesDate: -1, createdAt: -1 })
        .skip((currentPage - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      Sale.countDocuments(filter),

      Sale.aggregate([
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
      count: sales.length,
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
      sales,
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch sales");
  }
};

// =====================================================
// GET /api/v1/sales/:id
// =====================================================

export const getSaleById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid sale ID",
      });
    }

    const sale = await Sale.findOne({
      _id: req.params.id,
      companyId,
    }).lean();

    if (!sale) {
      return res.status(404).json({
        success: false,
        message: "Sale not found",
      });
    }

    return res.status(200).json({ success: true, sale });
  } catch (error) {
    return fail(res, error, "Unable to fetch sale");
  }
};

// =====================================================
// PUT /api/v1/sales/:id
// =====================================================

export const updateSale = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid sale ID",
      });
    }

    const existing = await Sale.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Sale not found",
      });
    }

    const common = await readCommon(
      {
        ...existing.toObject(),
        ...req.body,
        salesDate: req.body.salesDate || existing.salesDate,
      },
      companyId
    );

    const sale = await runInTransaction(async (session) => {
      await reverseStock({
        companyId,
        referenceType: "SALE",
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
          type: "SALE",
          quantity: -Math.abs(item.quantity),
          referenceType: "SALE",
          referenceId: existing._id,
          referenceNumber: existing.invoiceNumber,
          date: common.salesDate,
          note: `Sale to ${common.customerName}`,
          userId: req.user?._id,
          session,
        });
      }

      return existing;
    });

    return res.status(200).json({
      success: true,
      message: "Sale updated and stock corrected",
      sale,
    });
  } catch (error) {
    return fail(res, error, "Unable to update sale");
  }
};

// =====================================================
// DELETE /api/v1/sales/:id
// =====================================================

export const deleteSale = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid sale ID",
      });
    }

    const sale = await Sale.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!sale) {
      return res.status(404).json({
        success: false,
        message: "Sale not found",
      });
    }

    await runInTransaction(async (session) => {
      await reverseStock({
        companyId,
        referenceType: "SALE",
        referenceId: sale._id,
        session,
      });

      const deleteQuery = Sale.deleteOne({
        _id: sale._id,
        companyId,
      });

      if (session) deleteQuery.session(session);

      await deleteQuery;
    });

    return res.status(200).json({
      success: true,
      message: "Sale deleted and stock corrected",
    });
  } catch (error) {
    return fail(res, error, "Unable to delete sale");
  }
};
