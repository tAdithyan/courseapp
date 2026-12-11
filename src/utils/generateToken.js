
import jwt from "jsonwebtoken";

const generateToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured");
  }

  return jwt.sign(
    {
      companyId: user.companyId.toString(),
      role: user.role
    },
    process.env.JWT_SECRET,
    {
      subject: user._id.toString(),
      expiresIn: "7d"
    }
  );
};

export default generateToken;
