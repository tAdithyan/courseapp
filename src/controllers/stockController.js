import mongoose from "mongoose";

import Product from "../models/Product.js";
import Category from "../models/Category.js";
import StockTransaction from "../models/StockTransaction.js";

import {
  InventoryError,
  applyStock,
  errorStatus,
  escapeRegex,
  getCompanyId,
  isValidDate,
  isValidId,
  round2,
  toNumber,
  todayString,
} from "../utils/inventory.js";

const fail = (res, error, fallback) => {
  console.error(fallback, error);

  return res.status(errorStatus(error)).json({
    success: false,
    message: error.message || fallback,
  });
};

// Purchased, sold and adjusted totals for the given products.
const movementTotals = async (companyId, productIds) => {
  const rows = await StockTransaction.aggregate([
    {
      $match: {
        companyId: new mongoose.Types.ObjectId(String(companyId)),
        productId: { $in: productIds },
      },
    },
    {
      $group: {
        _id: {
          productId: "$productId",
          type: "$type",
        },
        quantity: { $sum: "$quantity" },
      },
    },
  ]);

  const map = new Map();

  rows.forEach((row) => {
    const key = String(row._id.productId);

    const item = map.get(key) || {
      purchased: 0,
      sold: 0,
      adjusted: 0,
    };

    if (row._id.type === "PURCHASE") item.purchased += row.quantity;
    if (row._id.type === "SALE") item.sold += Math.abs(row.quantity);
    if (row._id.type === "ADJUSTMENT_IN") item.adjusted += row.quantity;
    if (row._id.type === "ADJUSTMENT_OUT") item.adjusted += row.quantity;

    map.set(key, item);
  });

  return map;
};

// =====================================================
// GET /api/v1/stock
// =====================================================

export const getStock = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      search,
      categoryId,
      status,
      lowStock,
      page = 1,
      limit = 10,
    } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 10));

    const filter = { companyId };

    if (search && String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");

      filter.$or = [{ name: pattern }, { sku: pattern }];
    }

    if (categoryId && isValidId(categoryId)) filter.categoryId = categoryId;

    if (status === "Active" || status === "Inactive") {
      filter.status = status;
    }

    if (lowStock === "true") {
      filter.$expr = { $lte: ["$availableStock", "$minimumStock"] };
    }

    const [products, totalRecords, summaryRows, lowStockCount] =
      await Promise.all([
        Product.find(filter)
          .populate("categoryId", "name")
          .sort({ name: 1 })
          .skip((currentPage - 1) * pageLimit)
          .limit(pageLimit)
          .lean(),

        Product.countDocuments(filter),

        Product.aggregate([
          { $match: { companyId: new mongoose.Types.ObjectId(String(companyId)) } },
          {
            $group: {
              _id: null,
              totalProducts: { $sum: 1 },
              totalStockQuantity: { $sum: "$availableStock" },
              totalStockValue: {
                $sum: { $multiply: ["$availableStock", "$purchaseRate"] },
              },
            },
          },
        ]),

        Product.countDocuments({
          companyId,
          $expr: { $lte: ["$availableStock", "$minimumStock"] },
        }),
      ]);

    const totals = await movementTotals(
      companyId,
      products.map((product) => product._id)
    );

    const totalPages = Math.ceil(totalRecords / pageLimit);

    return res.status(200).json({
      success: true,
      count: products.length,
      pagination: {
        totalRecords,
        currentPage,
        totalPages,
        pageLimit,
        hasNextPage: currentPage < totalPages,
        hasPrevPage: currentPage > 1,
      },
      summary: {
        ...(summaryRows[0] || {
          totalProducts: 0,
          totalStockQuantity: 0,
          totalStockValue: 0,
        }),
        lowStockCount,
      },
      products: products.map((product) => {
        const movement = totals.get(String(product._id)) || {
          purchased: 0,
          sold: 0,
          adjusted: 0,
        };

        return {
          ...product,
          categoryName: product.categoryId?.name || "",
          categoryId: product.categoryId?._id || null,
          purchasedQuantity: round2(movement.purchased),
          soldQuantity: round2(movement.sold),
          adjustmentQuantity: round2(movement.adjusted),
          isLowStock:
            Number(product.availableStock) <= Number(product.minimumStock),
        };
      }),
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch stock");
  }
};

// =====================================================
// GET /api/v1/stock/history
// =====================================================

export const getStockHistory = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const {
      productId,
      type,
      from,
      to,
      search,
      page = 1,
      limit = 20,
    } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));

    const filter = { companyId };

    if (productId) {
      if (!isValidId(productId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid product ID",
        });
      }

      filter.productId = productId;
    }

    if (type) filter.type = type;

    if (search && String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");

      filter.$or = [{ productName: pattern }, { sku: pattern }];
    }

    if (from || to) {
      if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
        return res.status(400).json({
          success: false,
          message: "Dates must use YYYY-MM-DD",
        });
      }

      filter.date = {};

      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = to;
    }

    const [transactions, totalRecords] = await Promise.all([
      StockTransaction.find(filter)
        .sort({ date: -1, createdAt: -1 })
        .skip((currentPage - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      StockTransaction.countDocuments(filter),
    ]);

    const totalPages = Math.ceil(totalRecords / pageLimit);

    return res.status(200).json({
      success: true,
      count: transactions.length,
      pagination: {
        totalRecords,
        currentPage,
        totalPages,
        pageLimit,
        hasNextPage: currentPage < totalPages,
        hasPrevPage: currentPage > 1,
      },
      transactions,
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch stock history");
  }
};

// =====================================================
// POST /api/v1/stock/adjustment
// =====================================================

export const createAdjustment = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const { productId, type, quantity, reason, date } = req.body;

    if (!productId || !isValidId(productId)) {
      return res.status(400).json({
        success: false,
        message: "A valid product is required",
      });
    }

    const amount = toNumber(quantity);

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Quantity must be more than zero",
      });
    }

    const direction = String(type || "").toUpperCase();

    if (!["INCREASE", "DECREASE"].includes(direction)) {
      return res.status(400).json({
        success: false,
        message: "Adjustment type must be INCREASE or DECREASE",
      });
    }

    const adjustDate = date || todayString();

    if (!isValidDate(adjustDate)) {
      return res.status(400).json({
        success: false,
        message: "Adjustment date must use YYYY-MM-DD",
      });
    }

    const product = await Product.findOne({ _id: productId, companyId });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const updated = await applyStock({
      companyId,
      productId: product._id,
      productName: product.name,
      sku: product.sku,
      type: direction === "INCREASE" ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
      quantity: direction === "INCREASE" ? amount : -Math.abs(amount),
      referenceType: "ADJUSTMENT",
      referenceNumber: product.sku,
      date: adjustDate,
      note: String(reason || "Stock adjustment").trim(),
      userId: req.user?._id,
    });

    return res.status(201).json({
      success: true,
      message: `Stock ${direction === "INCREASE" ? "increased" : "decreased"} successfully`,
      product: updated,
    });
  } catch (error) {
    return fail(res, error, "Unable to adjust stock");
  }
};

// =====================================================
// GET /api/v1/stock/:productId
// =====================================================

export const getProductStock = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const { productId } = req.params;

    if (!isValidId(productId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const product = await Product.findOne({ _id: productId, companyId })
      .populate("categoryId", "name")
      .lean();

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const totals = await movementTotals(companyId, [product._id]);

    const movement = totals.get(String(product._id)) || {
      purchased: 0,
      sold: 0,
      adjusted: 0,
    };

    const transactions = await StockTransaction.find({
      companyId,
      productId: product._id,
    })
      .sort({ date: -1, createdAt: -1 })
      .limit(50)
      .lean();

    return res.status(200).json({
      success: true,
      product: {
        ...product,
        categoryName: product.categoryId?.name || "",
        categoryId: product.categoryId?._id || null,
        purchasedQuantity: round2(movement.purchased),
        soldQuantity: round2(movement.sold),
        adjustmentQuantity: round2(movement.adjusted),
        isLowStock:
          Number(product.availableStock) <= Number(product.minimumStock),
      },
      transactions,
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch product stock");
  }
};
