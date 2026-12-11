import Customer from "../models/Customer.js";
import Sale from "../models/Sale.js";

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
  phone: String(body.phone || "").trim(),
  email: String(body.email || "").trim(),
  address: String(body.address || "").trim(),
  gstNumber: String(body.gstNumber || "").trim().toUpperCase(),
  notes: String(body.notes || "").trim(),
  status: body.status === "Inactive" ? "Inactive" : "Active",
});

export const createCustomer = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const input = readInput(req.body);

    if (!input.name) {
      return res.status(400).json({
        success: false,
        message: "Customer name is required",
      });
    }

    const customer = await Customer.create({
      ...input,
      companyId,
      createdBy: req.user?._id || null,
    });

    return res.status(201).json({
      success: true,
      message: "Customer created successfully",
      customer,
    });
  } catch (error) {
    return fail(res, error, "Unable to create customer");
  }
};

export const getCustomers = async (req, res) => {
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
      const customers = await Customer.find(filter).sort({ name: 1 }).lean();

      return res.status(200).json({
        success: true,
        count: customers.length,
        customers,
      });
    }

    const [customers, totalRecords] = await Promise.all([
      Customer.find(filter)
        .sort({ name: 1 })
        .skip((currentPage - 1) * pageLimit)
        .limit(pageLimit)
        .lean(),

      Customer.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      count: customers.length,
      pagination: {
        totalRecords,
        currentPage,
        totalPages: Math.ceil(totalRecords / pageLimit),
        pageLimit,
      },
      customers,
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch customers");
  }
};

export const getCustomerById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer ID",
      });
    }

    const customer = await Customer.findOne({
      _id: req.params.id,
      companyId,
    }).lean();

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    return res.status(200).json({ success: true, customer });
  } catch (error) {
    return fail(res, error, "Unable to fetch customer");
  }
};

export const updateCustomer = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer ID",
      });
    }

    const customer = await Customer.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    const input = readInput({ ...customer.toObject(), ...req.body });

    if (!input.name) {
      return res.status(400).json({
        success: false,
        message: "Customer name is required",
      });
    }

    Object.assign(customer, input);

    await customer.save();

    return res.status(200).json({
      success: true,
      message: "Customer updated successfully",
      customer,
    });
  } catch (error) {
    return fail(res, error, "Unable to update customer");
  }
};

export const deleteCustomer = async (req, res) => {
  try {
    const companyId = getCompanyId(req);

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer ID",
      });
    }

    const customer = await Customer.findOne({
      _id: req.params.id,
      companyId,
    });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    const used = await Sale.exists({ companyId, customerId: customer._id });

    if (used) {
      customer.status = "Inactive";
      await customer.save();

      return res.status(200).json({
        success: true,
        message: "This customer has sales, so it was set to Inactive.",
        customer,
      });
    }

    await customer.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Customer deleted successfully",
    });
  } catch (error) {
    return fail(res, error, "Unable to delete customer");
  }
};
