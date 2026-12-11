import Category from "../models/Category.js";
import Product from "../models/Product.js";

import {
  InventoryError,
  errorStatus,
  escapeRegex,
  getCompanyId,
  isValidId,
} from "../utils/inventory.js";

const fail = (res, error, fallback) => {
  console.error(fallback, error);

  return res.status(errorStatus(error)).json({
    success: false,
    message: error.message || fallback,
  });
};

// =====================================================
// POST /api/v1/categories
// =====================================================

export const createCategory = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const name = String(req.body.name || "").trim();

    if (!name) throw new InventoryError("Category name is required", 400);

    const duplicate = await Category.findOne({
      companyId,
      name: new RegExp(`^${escapeRegex(name)}$`, "i"),
    });

    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "This category already exists",
      });
    }

    const category = await Category.create({
      companyId,
      name,
      description: String(req.body.description || "").trim(),
      status: req.body.status === "Inactive" ? "Inactive" : "Active",
      createdBy: req.user?._id || null,
    });

    return res.status(201).json({
      success: true,
      message: "Category created successfully",
      category,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This category already exists",
      });
    }

    return fail(res, error, "Unable to create category");
  }
};

// =====================================================
// GET /api/v1/categories
// =====================================================

export const getCategories = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const { search, status, page = 1, limit = 100 } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 100));

    const filter = { companyId };

    if (search && String(search).trim()) {
      filter.name = new RegExp(escapeRegex(String(search).trim()), "i");
    }

    if (status === "Active" || status === "Inactive") {
      filter.status = status;
    }

    const [categories, totalRecords] = await Promise.all([
      Category.find(filter)
        .sort({ name: 1 })
        .skip((currentPage - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      Category.countDocuments(filter),
    ]);

    const counts = await Product.aggregate([
      { $match: { companyId } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    ]);

    const countMap = new Map(
      counts.map((item) => [String(item._id), item.count])
    );

    return res.status(200).json({
      success: true,
      count: categories.length,
      pagination: {
        totalRecords,
        currentPage,
        totalPages: Math.ceil(totalRecords / pageLimit),
        pageLimit,
      },
      categories: categories.map((category) => ({
        ...category,
        productCount: countMap.get(String(category._id)) || 0,
      })),
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch categories");
  }
};

// =====================================================
// PUT /api/v1/categories/:id
// =====================================================

export const updateCategory = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const category = await Category.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();

      if (!name) throw new InventoryError("Category name is required", 400);

      const duplicate = await Category.findOne({
        companyId,
        _id: { $ne: category._id },
        name: new RegExp(`^${escapeRegex(name)}$`, "i"),
      });

      if (duplicate) {
        return res.status(409).json({
          success: false,
          message: "This category already exists",
        });
      }

      category.name = name;
    }

    if (req.body.description !== undefined) {
      category.description = String(req.body.description).trim();
    }

    if (req.body.status !== undefined) {
      category.status = req.body.status === "Inactive" ? "Inactive" : "Active";
    }

    await category.save();

    return res.status(200).json({
      success: true,
      message: "Category updated successfully",
      category,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This category already exists",
      });
    }

    return fail(res, error, "Unable to update category");
  }
};

// =====================================================
// DELETE /api/v1/categories/:id
// =====================================================

export const deleteCategory = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const category = await Category.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    const used = await Product.exists({
      companyId,
      categoryId: category._id,
    });

    if (used) {
      return res.status(400).json({
        success: false,
        message: "Products use this category. Move them first.",
      });
    }

    await category.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Category deleted successfully",
    });
  } catch (error) {
    return fail(res, error, "Unable to delete category");
  }
};
