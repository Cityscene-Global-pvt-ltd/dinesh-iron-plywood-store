import * as referenceService from "../services/referenceServices.js";

export const getAllReferences = async (req, res) => {
  try {
    const data = await referenceService.getFormattedReferences();
    res.status(200).json(data);
  } catch (error) {
    res.status(500).json({ message: "Error fetching references" });
  }
};

export const createReference = async (req, res) => {
  try {
    const { name, mobile, referenceNumber } = req.body;

    if (!name || !mobile || !referenceNumber) {
      return res
        .status(400)
        .json({ message: "Name, Mobile, and Reference Number are required" });
    }
    const user = req.user;

    const creator = user?.id || "";
    const id = await referenceService.createNewReference(
      req.body,
      creator,
      user,
    );

    res.status(201).json({ message: "Reference created successfully", id });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res
        .status(409)
        .json({ message: "Reference Number or Mobile already exists" });
    }
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const updateReference = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, mobile } = req.body;
    const user = req.user;

    if (!id || !name || !mobile) {
      return res
        .status(400)
        .json({ message: "ID, Name, and Mobile are required" });
    }

    await referenceService.modifyReference(id, req.body, user);
    res.status(200).json({ message: "Reference updated successfully" });
  } catch (error) {
    if (error.message === "REFERENCE_NOT_FOUND") {
      return res.status(404).json({ message: "Reference not found" });
    }
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Mobile number already exists" });
    }
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const deleteReference = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({ message: "ID is required" });
    }
    const user = req.user;

    await referenceService.removeReference(id, user);
    res.status(200).json({ message: "Reference deleted successfully" });
  } catch (error) {
    if (error.message === "REFERENCE_NOT_FOUND") {
      return res.status(404).json({ message: "Reference not found" });
    }
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const redeemPoints = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;
    const result = await referenceService.redeemPoints(id, req.body, user);
    res.status(200).json({ message: "Points redeemed successfully", data: result });
  } catch (error) {
    if (error.message === "REFERENCE_NOT_FOUND") {
      return res.status(404).json({ message: "Reference not found" });
    }
    if (
      error.message?.startsWith("BANK_ACCOUNT_REQUIRED") ||
      error.message.startsWith("INSUFFICIENT_POINTS") ||
      error.message.includes("greater than 0")
    ) {
      return res.status(400).json({
        message: error.message?.startsWith("BANK_ACCOUNT_REQUIRED")
          ? "Bank account is required for non-cash payments"
          : error.message,
      });
    }
    res.status(500).json({ message: error.message || "Failed to redeem points" });
  }
};

export const getReferenceRedemptions = async (req, res) => {
  try {
    const { id } = req.params;
    const redemptions = await referenceService.getReferenceRedemptions(id);
    res.status(200).json(redemptions);
  } catch (error) {
    res.status(500).json({ message: "Error fetching redemptions" });
  }
};

export const getReferencePointsLedger = async (req, res) => {
  try {
    const { id } = req.params;
    const ledger = await referenceService.getReferencePointsLedger(id);
    res.status(200).json(ledger);
  } catch (error) {
    if (error.message === "REFERENCE_NOT_FOUND") {
      return res.status(404).json({ message: "Reference not found" });
    }
    res.status(500).json({ message: "Error fetching points ledger" });
  }
};

export const adjustReferencePoints = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await referenceService.adjustPoints(id, req.body, req.user);
    res.status(200).json({ message: "Points adjusted successfully", data: result });
  } catch (error) {
    if (error.message === "FORBIDDEN") {
      return res.status(403).json({ message: "Only Admin or Super Admin can adjust points" });
    }
    if (error.message === "REFERENCE_NOT_FOUND") {
      return res.status(404).json({ message: "Reference not found" });
    }
    if (
      error.message.startsWith("INSUFFICIENT_POINTS") ||
      error.message === "INVALID_ADJUSTMENT_TYPE" ||
      error.message.includes("greater than 0")
    ) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: error.message || "Failed to adjust points" });
  }
};

export const deletePointAdjustment = async (req, res) => {
  try {
    const { entryId } = req.params;
    const reverted = await referenceService.removePointAdjustment(entryId, req.user);
    res.status(200).json({ message: "Point adjustment reverted successfully", data: reverted });
  } catch (error) {
    if (error.message === "FORBIDDEN") {
      return res.status(403).json({ message: "Only Admin or Super Admin can revert adjustments" });
    }
    if (error.message === "POINT_ENTRY_NOT_FOUND" || error.message === "REFERENCE_NOT_FOUND") {
      return res.status(404).json({ message: "Point adjustment entry not found" });
    }
    if (
      error.message === "ENTRY_NOT_REVERTIBLE" ||
      error.message === "CANNOT_REVERT_ALREADY_REDEEMED"
    ) {
      return res.status(400).json({
        message:
          error.message === "CANNOT_REVERT_ALREADY_REDEEMED"
            ? "Cannot revert added points that have already been redeemed"
            : "This ledger entry cannot be reverted",
      });
    }
    res.status(500).json({ message: error.message || "Failed to revert adjustment" });
  }
};

export const getAllRedemptions = async (req, res) => {
  try {
    const redemptions = await referenceService.getAllRedemptions();
    res.status(200).json(redemptions);
  } catch (error) {
    res.status(500).json({ message: "Error fetching all redemptions" });
  }
};

export const cancelRedemption = async (req, res) => {
  try {
    const { redemptionId } = req.params;
    const user = req.user;
    const reverted = await referenceService.cancelRedemption(redemptionId, user);
    res.status(200).json({ message: "Redemption reverted successfully", data: reverted });
  } catch (error) {
    if (error.message === "REDEMPTION_NOT_FOUND") {
      return res.status(404).json({ message: "Redemption not found" });
    }
    res.status(500).json({ message: error.message || "Failed to cancel redemption" });
  }
};

export const importReferencesController = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded" });
    }
    const result = await referenceService.bulkImportReferences(req.file, req.user);
    return res.status(200).json({
      success: true,
      message: `Successfully imported ${result.affectedRows} references${result.skippedDuplicates ? ` (${result.skippedDuplicates} duplicates skipped)` : ""}`,
      ...result,
    });
  } catch (error) {
    console.error("Bulk reference import error:", error);
    const badRequestErrors = [
      "EMPTY_FILE",
      "FILE_NOT_FOUND",
      "UNSUPPORTED_FILE_FORMAT",
      "NO_VALID_ROWS",
      "ALL_DUPLICATES",
    ];
    const msg =
      error.message === "ALL_DUPLICATES"
        ? "All rows in the file already exist in References."
        : error.message || "Internal Server Error";
    return res
      .status(badRequestErrors.includes(error.message) ? 400 : 500)
      .json({ success: false, message: msg });
  }
};
