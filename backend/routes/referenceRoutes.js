import express from "express";
import {
  createReference,
  deleteReference,
  getAllReferences,
  updateReference,
  redeemPoints,
  getReferenceRedemptions,
  getReferencePointsLedger,
  adjustReferencePoints,
  deletePointAdjustment,
  getAllRedemptions,
  cancelRedemption,
  importReferencesController,
} from "../controllers/referenceController.js";
import upload from "../middleware/upload.js";

const router = express.Router();

router.get("/redemptions/all", getAllRedemptions);
router.delete("/redemptions/:redemptionId", cancelRedemption);
router.delete("/points-ledger/:entryId", deletePointAdjustment);

router.post("/", createReference);
router.get("/", getAllReferences);
router.put("/:id", updateReference);
router.delete("/:id", deleteReference);

router.post("/:id/redeem", redeemPoints);
router.get("/:id/redemptions", getReferenceRedemptions);
router.get("/:id/points-ledger", getReferencePointsLedger);
router.post("/:id/adjust-points", adjustReferencePoints);
router.post("/upload-references", upload.single("file"), importReferencesController);

export default router;
