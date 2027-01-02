
import mongoose from "mongoose";

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 100,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    image: {
      type: String,
      default: null,
      trim: true,
    },
    // Optional category-level commission override. Null inherits the
    // platform default; vendor overrides still take precedence.
    commissionRate: {
      type: mongoose.Schema.Types.Decimal128,
      default: null,
      validate: {
        validator: (value) => {
          if (value === null || value === undefined) return true;

          const rate = Number(value.toString());

          return (
            Number.isFinite(rate) &&
            rate >= 0 &&
            rate <= 1
          );
        },
        message: "Commission rate must be between 0 and 1.",
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

categorySchema.index({ isActive: 1, name: 1 });

const Category = mongoose.model("Category", categorySchema);

export default Category;
