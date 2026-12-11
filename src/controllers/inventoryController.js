import mongoose from "mongoose";

import Product from "../models/Product.js";
import Purchase from "../models/Purchase.js";
import Sale from "../models/Sale.js";

import {
  errorStatus,
  escapeRegex,
  getCompanyId,
  isValidDate,
  todayString,
} from "../utils/inventory.js";

const fail = (res, error, fallback) => {
  console.error(fallback, error);

  return res.status(errorStatus(error)).json({
    success: false,
    message: error.message || fallback,
  });
};

const monthKey = (date) => String(date || "").slice(0, 7);

const lastMonths = (count) => {
  const months = [];
  const now = new Date();

  for (let index = count - 1; index >= 0; index--) {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);

    months.push(
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
    );
  }

  return months;
};

// =====================================================
// GET /api/v1/inventory/dashboard
// =====================================================

export const getInventoryDashboard = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const objectId = new mongoose.Types.ObjectId(String(companyId));
    const today = todayString();

    const [
      productRows,
      lowStockCount,
      purchaseTotals,
      saleTotals,
      todayPurchaseTotals,
      todaySaleTotals,
      monthlyPurchases,
      monthlySales,
      topProducts,
      recentPurchases,
      recentSales,
      lowStockProducts,
    ] = await Promise.all([
      Product.aggregate([
        { $match: { companyId: objectId } },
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

      Purchase.aggregate([
        { $match: { companyId: objectId } },
        {
          $group: {
            _id: null,
            total: { $sum: "$grandTotal" },
            count: { $sum: 1 },
          },
        },
      ]),

      Sale.aggregate([
        { $match: { companyId: objectId } },
        {
          $group: {
            _id: null,
            total: { $sum: "$grandTotal" },
            count: { $sum: 1 },
          },
        },
      ]),

      Purchase.aggregate([
        { $match: { companyId: objectId, purchaseDate: today } },
        { $group: { _id: null, total: { $sum: "$grandTotal" } } },
      ]),

      Sale.aggregate([
        { $match: { companyId: objectId, salesDate: today } },
        { $group: { _id: null, total: { $sum: "$grandTotal" } } },
      ]),

      Purchase.aggregate([
        { $match: { companyId: objectId } },
        {
          $group: {
            _id: { $substr: ["$purchaseDate", 0, 7] },
            total: { $sum: "$grandTotal" },
          },
        },
      ]),

      Sale.aggregate([
        { $match: { companyId: objectId } },
        {
          $group: {
            _id: { $substr: ["$salesDate", 0, 7] },
            total: { $sum: "$grandTotal" },
          },
        },
      ]),

      Sale.aggregate([
        { $match: { companyId: objectId } },
        { $unwind: "$items" },
        {
          $group: {
            _id: "$items.productId",
            name: { $first: "$items.productName" },
            sku: { $first: "$items.sku" },
            quantity: { $sum: "$items.quantity" },
            amount: { $sum: "$items.total" },
          },
        },
        { $sort: { quantity: -1 } },
        { $limit: 5 },
      ]),

      Purchase.find({ companyId })
        .select("invoiceNumber supplierName purchaseDate grandTotal paymentStatus")
        .sort({ purchaseDate: -1, createdAt: -1 })
        .limit(5)
        .lean(),

      Sale.find({ companyId })
        .select("invoiceNumber customerName salesDate grandTotal paymentStatus")
        .sort({ salesDate: -1, createdAt: -1 })
        .limit(5)
        .lean(),

      Product.find({
        companyId,
        $expr: { $lte: ["$availableStock", "$minimumStock"] },
      })
        .select("name sku unit availableStock minimumStock")
        .sort({ availableStock: 1 })
        .limit(6)
        .lean(),
    ]);

    const months = lastMonths(6);

    const purchaseMap = new Map(
      monthlyPurchases.map((item) => [item._id, item.total])
    );

    const salesMap = new Map(monthlySales.map((item) => [item._id, item.total]));

    const productSummary = productRows[0] || {
      totalProducts: 0,
      totalStockQuantity: 0,
      totalStockValue: 0,
    };

    return res.status(200).json({
      success: true,
      dashboard: {
        cards: {
          totalProducts: productSummary.totalProducts,
          totalStockQuantity: productSummary.totalStockQuantity,
          totalPurchaseAmount: purchaseTotals[0]?.total || 0,
          totalSalesAmount: saleTotals[0]?.total || 0,
          lowStockProducts: lowStockCount,
          totalStockValue: productSummary.totalStockValue,
          todayPurchases: todayPurchaseTotals[0]?.total || 0,
          todaySales: todaySaleTotals[0]?.total || 0,
          purchaseCount: purchaseTotals[0]?.count || 0,
          saleCount: saleTotals[0]?.count || 0,
        },

        monthly: months.map((month) => ({
          month,
          purchases: purchaseMap.get(month) || 0,
          sales: salesMap.get(month) || 0,
        })),

        topProducts,
        recentPurchases,
        recentSales,
        lowStockProducts,
      },
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch inventory dashboard");
  }
};

// =====================================================
// GET /api/v1/inventory/reports
// Filters: from, to, categoryId, productId, search
// =====================================================

export const getInventoryReports = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const objectId = new mongoose.Types.ObjectId(String(companyId));

    const { from, to, categoryId, search } = req.query;

    if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
      return res.status(400).json({
        success: false,
        message: "Dates must use YYYY-MM-DD",
      });
    }

    const purchaseMatch = { companyId: objectId };
    const saleMatch = { companyId: objectId };

    if (from) {
      purchaseMatch.purchaseDate = { $gte: from };
      saleMatch.salesDate = { $gte: from };
    }

    if (to) {
      purchaseMatch.purchaseDate = {
        ...(purchaseMatch.purchaseDate || {}),
        $lte: to,
      };

      saleMatch.salesDate = {
        ...(saleMatch.salesDate || {}),
        $lte: to,
      };
    }

    const productFilter = { companyId };

    if (search && String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), "i");

      productFilter.$or = [{ name: pattern }, { sku: pattern }];
    }

    if (categoryId) productFilter.categoryId = categoryId;

    const [products, purchaseByDate, saleByDate, purchaseByProduct, saleByProduct, purchaseTotals, saleTotals] =
      await Promise.all([
        Product.find(productFilter)
          .populate("categoryId", "name")
          .sort({ name: 1 })
          .lean(),

        Purchase.aggregate([
          { $match: purchaseMatch },
          {
            $group: {
              _id: "$purchaseDate",
              count: { $sum: 1 },
              amount: { $sum: "$grandTotal" },
            },
          },
          { $sort: { _id: 1 } },
        ]),

        Sale.aggregate([
          { $match: saleMatch },
          {
            $group: {
              _id: "$salesDate",
              count: { $sum: 1 },
              amount: { $sum: "$grandTotal" },
            },
          },
          { $sort: { _id: 1 } },
        ]),

        Purchase.aggregate([
          { $match: purchaseMatch },
          { $unwind: "$items" },
          {
            $group: {
              _id: "$items.productId",
              name: { $first: "$items.productName" },
              quantity: { $sum: "$items.quantity" },
              amount: { $sum: "$items.total" },
            },
          },
        ]),

        Sale.aggregate([
          { $match: saleMatch },
          { $unwind: "$items" },
          {
            $group: {
              _id: "$items.productId",
              name: { $first: "$items.productName" },
              quantity: { $sum: "$items.quantity" },
              amount: { $sum: "$items.total" },
            },
          },
        ]),

        Purchase.aggregate([
          { $match: purchaseMatch },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              amount: { $sum: "$grandTotal" },
              paid: { $sum: "$paidAmount" },
              balance: { $sum: "$balanceAmount" },
            },
          },
        ]),

        Sale.aggregate([
          { $match: saleMatch },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              amount: { $sum: "$grandTotal" },
              paid: { $sum: "$paidAmount" },
              balance: { $sum: "$balanceAmount" },
            },
          },
        ]),
      ]);

    const purchaseMap = new Map(
      purchaseByProduct.map((item) => [String(item._id), item])
    );

    const saleMap = new Map(
      saleByProduct.map((item) => [String(item._id), item])
    );

    const dateMap = new Map();

    purchaseByDate.forEach((item) => {
      dateMap.set(item._id, {
        date: item._id,
        purchaseCount: item.count,
        purchaseAmount: item.amount,
        saleCount: 0,
        saleAmount: 0,
      });
    });

    saleByDate.forEach((item) => {
      const row = dateMap.get(item._id) || {
        date: item._id,
        purchaseCount: 0,
        purchaseAmount: 0,
        saleCount: 0,
        saleAmount: 0,
      };

      row.saleCount = item.count;
      row.saleAmount = item.amount;

      dateMap.set(item._id, row);
    });

    return res.status(200).json({
      success: true,
      from: from || "",
      to: to || "",
      totals: {
        purchases: purchaseTotals[0] || {
          count: 0,
          amount: 0,
          paid: 0,
          balance: 0,
        },
        sales: saleTotals[0] || {
          count: 0,
          amount: 0,
          paid: 0,
          balance: 0,
        },
      },
      productWise: products.map((product) => {
        const purchased = purchaseMap.get(String(product._id));
        const sold = saleMap.get(String(product._id));

        return {
          productId: product._id,
          name: product.name,
          sku: product.sku,
          unit: product.unit,
          categoryName: product.categoryId?.name || "",
          openingStock: product.openingStock,
          availableStock: product.availableStock,
          minimumStock: product.minimumStock,
          purchaseRate: product.purchaseRate,
          stockValue:
            Math.round(
              Number(product.availableStock) * Number(product.purchaseRate) * 100
            ) / 100,
          purchasedQuantity: purchased?.quantity || 0,
          purchasedAmount: purchased?.amount || 0,
          soldQuantity: sold?.quantity || 0,
          soldAmount: sold?.amount || 0,
          isLowStock:
            Number(product.availableStock) <= Number(product.minimumStock),
        };
      }),
      dateWise: [...dateMap.values()].sort((a, b) =>
        a.date < b.date ? 1 : -1
      ),
    });
  } catch (error) {
    return fail(res, error, "Unable to fetch inventory reports");
  }
};
