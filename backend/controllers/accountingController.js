import * as voucherService from "../services/accountingServices.js";

export const getAllVouchers = async (req, res) => {
  try {
    const data = await voucherService.getVouchers();
    res.status(200).json(data);
  } catch (error) {
    res.status(500).json({ message: "Error fetching voucher records" });
  }
};

export const getAccountingOverview = async (req, res) => {
  try {
    const overview = await voucherService.getAccountingOverview();
    res.status(200).json(overview);
  } catch (error) {
    console.error("Accounting overview error:", error);
    res.status(500).json({ message: "Error calculating financial position" });
  }
};

export const getDirectSettlements = async (req, res) => {
  try {
    const data = await voucherService.getDirectSettlements();
    res.status(200).json(data);
  } catch (error) {
    console.error("Direct settlements error:", error);
    res.status(500).json({ message: "Error fetching direct settlements" });
  }
};

export const getPartyLedger = async (req, res) => {
  try {
    const { entityType, entityId } = req.query;
    const ledger = await voucherService.getPartyLedger(entityType, entityId);
    res.status(200).json(ledger);
  } catch (error) {
    if (error.message === "INVALID_PARTY_QUERY") {
      return res.status(400).json({ message: "Valid entityType and entityId are required" });
    }
    if (error.message === "PARTY_NOT_FOUND") {
      return res.status(404).json({ message: "Party not found" });
    }
    console.error("Party ledger error:", error);
    res.status(500).json({ message: "Error fetching party ledger" });
  }
};

export const updateChequeStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;
    const result = await voucherService.updateChequeStatus(id, req.body, user);
    res.status(200).json({
      message: `Cheque marked as ${result.chequeStatus.toLowerCase()}`,
      ...result,
    });
  } catch (error) {
    if (error.message === "UNAUTHORIZED_ACTION") {
      return res.status(403).json({ message: "Only Admin or Super Admin can update cheque status" });
    }
    if (error.message === "VOUCHER_NOT_FOUND") {
      return res.status(404).json({ message: "Cheque voucher not found" });
    }
    if (error.message === "NOT_A_CHEQUE" || error.message === "INVALID_CHEQUE_STATUS") {
      return res.status(400).json({ message: error.message });
    }
    console.error("Cheque update error:", error);
    res.status(500).json({ message: error.message || "Failed to update cheque status" });
  }
};

export const createVoucher = async (req, res) => {
  try {
    const user = req.user;
    const voucherId = await voucherService.createVoucher(req.body, user);
    res.status(201).json({ message: "Voucher posted successfully", voucherId });
  } catch (error) {
    res
      .status(400)
      .json({ message: error.message || "Failed to create voucher" });
  }
};

export const updateVoucher = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;
    await voucherService.updateVoucher(id, req.body, user);
    res.status(200).json({ message: "Voucher updated successfully" });
  } catch (error) {
    if (error.message === "VOUCHER_NOT_FOUND") {
      return res.status(404).json({ message: "Voucher not found" });
    }
    if (error.message === "AUTO_VOUCHER_LOCKED") {
      return res.status(400).json({
        message: "Auto-synced bank entries cannot be edited here. Update the original transaction instead.",
      });
    }
    res.status(500).json({ message: error.message || "Internal server error" });
  }
};

export const deleteVoucher = async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;
    await voucherService.removeVoucher(id, user);
    res.status(200).json({ message: "Voucher deleted successfully" });
  } catch (error) {
    if (error.message === "VOUCHER_NOT_FOUND") {
      return res.status(404).json({ message: "Voucher not found" });
    }
    if (error.message === "AUTO_VOUCHER_LOCKED") {
      return res.status(400).json({
        message: "Auto-synced bank entries cannot be deleted here. Delete or revert the original transaction instead.",
      });
    }
    res.status(500).json({ message: error.message || "Internal server error" });
  }
};

export const approveVoucher = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body; // should be 'APPROVED' or 'REJECTED'
    const user = req.user;
    await voucherService.approveVoucher(id, status, user);
    res.status(200).json({ message: `Voucher ${status.toLowerCase()} successfully` });
  } catch (error) {
    if (error.message === "UNAUTHORIZED_ACTION") {
      return res.status(403).json({ message: "Only Super Admin can approve vouchers" });
    }
    if (error.message === "VOUCHER_NOT_FOUND") {
      return res.status(404).json({ message: "Voucher not found" });
    }
    res.status(500).json({ message: error.message || "Internal server error" });
  }
};
