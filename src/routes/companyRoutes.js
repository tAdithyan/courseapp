
import express from "express";

import {
  RegisterCompany,
  loginCompany,
  getAllCompany,
  editCompany,
  updateCompanyStatus
} from "../controllers/companyAuthController.js";

const router = express.Router();

router.post("/companyregister", RegisterCompany);
router.post("/companylogin", loginCompany);
router.get("/allcompanys", getAllCompany);
router.put("/:companyId", editCompany);

router.put("/:companyId/status", updateCompanyStatus);

export default router;
