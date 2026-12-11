import mongoose from "mongoose";

import Product, { PRODUCT_UNITS } from "../models/Product.js";
import Category from "../models/Category.js";
import Purchase from "../models/Purchase.js";
import Sale from "../models/Sale.js";
import StockTransaction from "../models/StockTransaction.js";

import {
  InventoryError,
  errorStatus,
  escapeRegex,
  getCompanyId,
  isValidId,
  round2,
  toNumber,
} from "../utils/inventory.js";

const fail = (res, error, fallback) => {
  console.error(fallback, error);

  return res.status(errorStatus(error)).json({
    success: false,
    message: error.message || fallback,
  });
};

const readProductInput = async (body, companyId) => {
  const name = String(body.name || "").trim();
  const sku = String(body.sku || "").trim().toUpperCase();

  if (!name) throw new InventoryError("Product name is required", 400);
  if (!sku) throw new InventoryError("Product code is required", 400);

  if (sku.length > 40) {
    throw new InventoryError("Product code is too long", 400);
  }

  const unit = PRODUCT_UNITS.includes(body.unit) ? body.unit : "Nos";

  const purchaseRate = toNumber(body.purchaseRate, 0);
  const salesRate = toNumber(body.salesRate, 0);
  const openingStock = toNumber(body.openingStock, 0);
  const minimumStock = toNumber(body.minimumStock, 0);
  const gstPercentage = toNumber(body.gstPercentage, 0);

  for (const [label, value] of [
    ["Purchase rate", purchaseRate],
    ["Sales rate", salesRate],
    ["Opening stock", openingStock],
    ["Minimum stock", minimumStock],
    ["GST percentage", gstPercentage],
  ]) {
    if (!Number.isFinite(value) || value < 0) {
      throw new InventoryError(`${label} must be zero or more`, 400);
    }
  }

  if (gstPercentage > 100) {
    throw new InventoryError("GST percentage cannot be more than 100", 400);
  }

  let categoryId = body.categoryId || null;

  if (categoryId) {
    if (!isValidId(categoryId)) {
      throw new InventoryError("Invalid category", 400);
    }

    const category = await Category.findOne({ _id: categoryId, companyId });

    if (!category) throw new InventoryError("Category not found", 404);
  } else {
    categoryId = null;
  }

  const status = body.status === "Inactive" ? "Inactive" : "Active";

  const image = String(body.image || "").trim();

  if (image && image.length > 1000) {
    throw new InventoryError("Image link is too long", 400);
  }

  return {
    name,
    sku,
    categoryId,
    description: String(body.description || "").trim(),
    unit,
    purchaseRate: round2(purchaseRate),
    salesRate: round2(salesRate),
    openingStock: round2(openingStock),
    minimumStock: round2(minimumStock),
    gstPercentage: round2(gstPercentage),
    image,
    status,
  };
};

// =====================================================
// POST /api/v1/products
// =====================================================

export const createProduct = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const input = await readProductInput(req.body, companyId);

    const duplicate = await Product.findOne({ companyId, sku: input.sku });

    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "This product code is already used",
      });
    }

    const product = await Product.create({
      ...input,
      companyId,
      availableStock: input.openingStock,
      createdBy: req.user?._id || null,
    });

    if (input.openingStock > 0) {
      await StockTransaction.create({
        companyId,
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        type: "OPENING",
        quantity: input.openingStock,
        balanceAfter: product.availableStock,
        referenceType: "PRODUCT",
        referenceId: product._id,
        referenceNumber: product.sku,
        date: new Date().toISOString().slice(0, 10),
        note: "Opening stock",
        createdBy: req.user?._id || null,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Product created successfully",
      product,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This product code is already used",
      });
    }

    return fail(res, error, "Unable to create product");
  }
};

// =====================================================
// GET /api/v1/products
// =====================================================

export const getProducts = async (req, res) => {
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
    const pageLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

    const filter = { companyId };

    if (search && String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");

      filter.$or = [{ name: pattern }, { sku: pattern }];
    }

    if (categoryId && isValidId(categoryId)) {
      filter.categoryId = categoryId;
    }

    if (status === "Active" || status === "Inactive") {
      filter.status = status;
    }

    if (lowStock === "true") {
      filter.$expr = { $lte: ["$availableStock", "$minimumStock"] };
    }

    const [products, totalRecords] = await Promise.all([
      Product.find(filter)
        .populate("categoryId", "name")
        .sort({ createdAt: -1 })
        .skip((currentPage - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      Product.countDocuments(filter),
    ]);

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
      products: products.map((product) => ({
        ...product,
        categoryName: product.categoryId?.name || "",
        categoryId: product.categoryId?._id || null,
        isLowStock: Number(product.availableStock) <= Number(product.minimumStock),
      })),
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch products");
  }
};

// =====================================================
// GET /api/v1/products/:id
// =====================================================

export const getProductById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const product = await Product.findOne({
      _id: req.params.id,
      companyId,
    })
      .populate("categoryId", "name")
      .lean();

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    return res.status(200).json({
      success: true,
      product: {
        ...product,
        categoryName: product.categoryId?.name || "",
        categoryId: product.categoryId?._id || null,
        isLowStock: Number(product.availableStock) <= Number(product.minimumStock),
      },
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch product");
  }
};

// =====================================================
// PUT /api/v1/products/:id
// =====================================================

export const updateProduct = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const product = await Product.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const input = await readProductInput(
      { ...product.toObject(), ...req.body },
      companyId
    );

    const duplicate = await Product.findOne({
      companyId,
      sku: input.sku,
      _id: { $ne: product._id },
    });

    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "This product code is already used",
      });
    }

    // An opening stock change moves the available stock by the same amount.
    const openingDelta = round2(input.openingStock - product.openingStock);

    if (openingDelta !== 0) {
      const filter = { _id: product._id, companyId };

      if (openingDelta < 0) filter.availableStock = { $gte: Math.abs(openingDelta) };

      const updated = await Product.findOneAndUpdate(
        filter,
        { $inc: { availableStock: openingDelta } },
        { new: true }
      );

      if (!updated) {
        return res.status(400).json({
          success: false,
          message:
            "The opening stock is lower than the stock already sold. Adjust the stock first.",
        });
      }

      await StockTransaction.create({
        companyId,
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        type: openingDelta > 0 ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
        quantity: openingDelta,
        balanceAfter: updated.availableStock,
        referenceType: "PRODUCT",
        referenceId: product._id,
        referenceNumber: product.sku,
        date: new Date().toISOString().slice(0, 10),
        note: "Opening stock changed",
        createdBy: req.user?._id || null,
      });
    }

    Object.assign(product, input, { updatedBy: req.user?._id || null });

    await product.save();

    return res.status(200).json({
      success: true,
      message: "Product updated successfully",
      product,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This product code is already used",
      });
    }

    return fail(res, error, "Unable to update product");
  }
};

// =====================================================
// DELETE /api/v1/products/:id
// A product with history is made Inactive instead.
// =====================================================

export const deleteProduct = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const product = await Product.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const [purchase, sale, movement] = await Promise.all([
      Purchase.exists({ companyId, "items.productId": product._id }),
      Sale.exists({ companyId, "items.productId": product._id }),
      StockTransaction.exists({
        companyId,
        productId: product._id,
        type: { $nin: ["OPENING", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"] },
      }),
    ]);

    if (purchase || sale || movement) {
      product.status = "Inactive";
      await product.save();

      return res.status(200).json({
        success: true,
        message:
          "This product has transaction history, so it was set to Inactive.",
        product,
      });
    }

    await StockTransaction.deleteMany({ companyId, productId: product._id });
    await product.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Product deleted successfully",
    });
  } catch (error) {
    return fail(res, error, "Unable to delete product");
  }
};
