import express from "express";
import {
  createVoucher,
  deleteVoucher,
  getAllVouchers,
  getAccountingOverview,
  getDirectSettlements,
  getPartyLedger,
  updateVoucher,
  approveVoucher,
  updateChequeStatus,
} from "../controllers/accountingController.js";

const router = express.Router();

router.get("/overview", getAccountingOverview);
router.get("/direct-settlements", getDirectSettlements);
router.get("/party-ledger", getPartyLedger);
router.post("/", createVoucher);
router.get("/", getAllVouchers);
router.put("/:id", updateVoucher);
router.put("/:id/approve", approveVoucher);
router.put("/cheques/:id/status", updateChequeStatus);
router.delete("/:id", deleteVoucher);

export default router;
