import Supplier from "../models/Supplier.js";
import Purchase from "../models/Purchase.js";

import {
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

const readInput = (body) => ({
  name: String(body.name || "").trim(),
  contactPerson: String(body.contactPerson || "").trim(),
  phone: String(body.phone || "").trim(),
  email: String(body.email || "").trim(),
  address: String(body.address || "").trim(),
  gstNumber: String(body.gstNumber || "").trim().toUpperCase(),
  notes: String(body.notes || "").trim(),
  status: body.status === "Inactive" ? "Inactive" : "Active",
});

export const createSupplier = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const input = readInput(req.body);

    if (!input.name) {
      return res.status(400).json({
        success: false,
        message: "Supplier name is required",
      });
    }

    const supplier = await Supplier.create({
      ...input,
      companyId,
      createdBy: req.user?._id || null,
    });

    return res.status(201).json({
      success: true,
      message: "Supplier created successfully",
      supplier,
    });
  } catch (error) {
    return fail(res, error, "Unable to create supplier");
  }
};

export const getSuppliers = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    const { search, page = 1, limit = 10, all } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const pageLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 10));

    const filter = { companyId };

    if (search && String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");

      filter.$or = [{ name: pattern }, { phone: pattern }, { email: pattern }];
    }

    if (all === "true") {
      const suppliers = await Supplier.find(filter).sort({ name: 1 }).lean();

      return res.status(200).json({
        success: true,
        count: suppliers.length,
        suppliers,
      });
    }

    const [suppliers, totalRecords] = await Promise.all([
      Supplier.find(filter)
        .sort({ name: 1 })
        .skip((currentPage - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      Supplier.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      count: suppliers.length,
      pagination: {
        totalRecords,
        currentPage,
        totalPages: Math.ceil(totalRecords / pageLimit),
        pageLimit,
      },
      suppliers,
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch suppliers");
  }
};

export const getSupplierById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid supplier ID",
      });
    }

    const supplier = await Supplier.findOne({
      _id: req.params.id,
      companyId,
    }).lean();

    if (!supplier) {
      return res.status(404).json({
        success: false,
        message: "Supplier not found",
      });
    }

    return res.status(200).json({ success: true, supplier });
  } catch (error) {
    return fail(res, error, "Unable to fetch supplier");
  }
};

export const updateSupplier = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid supplier ID",
      });
    }

    const supplier = await Supplier.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!supplier) {
      return res.status(404).json({
        success: false,
        message: "Supplier not found",
      });
    }

    const input = readInput({ ...supplier.toObject(), ...req.body });

    if (!input.name) {
      return res.status(400).json({
        success: false,
        message: "Supplier name is required",
      });
    }

    Object.assign(supplier, input);

    await supplier.save();

    return res.status(200).json({
      success: true,
      message: "Supplier updated successfully",
      supplier,
    });
  } catch (error) {
    return fail(res, error, "Unable to update supplier");
  }
};

export const deleteSupplier = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid supplier ID",
      });
    }

    const supplier = await Supplier.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!supplier) {
      return res.status(404).json({
        success: false,
        message: "Supplier not found",
      });
    }

    const used = await Purchase.exists({ companyId, supplierId: supplier._id });

    if (used) {
      supplier.status = "Inactive";
      await supplier.save();

      return res.status(200).json({
        success: true,
        message:
          "This supplier has purchases, so it was set to Inactive.",
        supplier,
      });
    }

    await supplier.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Supplier deleted successfully",
    });
  } catch (error) {
    return fail(res, error, "Unable to delete supplier");
  }
};
