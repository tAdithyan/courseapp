import mongoose from "mongoose";

export const PRODUCT_UNITS = [
  "Nos",
  "Piece",
  "Kg",
  "Gram",
  "Litre",
  "ml",
  "Box",
  "Packet",
  "Dozen",
  "Meter",
  "Other",
];

const productSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    name: {
      type: String,
      required: [true, "Product name is required"],
      trim: true,
    },

    sku: {
      type: String,
      required: [true, "Product code is required"],
      trim: true,
      uppercase: true,
    },

    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
      index: true,
    },

    description: {
      type: String,
      trim: true,
      default: "",
    },

    unit: {
      type: String,
      enum: PRODUCT_UNITS,
      default: "Nos",
    },

    purchaseRate: {
      type: Number,
      default: 0,
      min: 0,
    },

    salesRate: {
      type: Number,
      default: 0,
      min: 0,
    },

    openingStock: {
      type: Number,
      default: 0,
      min: 0,
    },

    availableStock: {
      type: Number,
      default: 0,
    },

    minimumStock: {
      type: Number,
      default: 0,
      min: 0,
    },

    gstPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    image: {
      type: String,
      trim: true,
      default: "",
    },

    status: {
      type: String,
      enum: ["Active", "Inactive"],
      default: "Active",
      index: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

productSchema.index({ companyId: 1, sku: 1 }, { unique: true });
productSchema.index({ companyId: 1, name: 1 });
productSchema.index({ companyId: 1, availableStock: 1 });

const Product =
  mongoose.models.Product || mongoose.model("Product", productSchema);

export default Product;
