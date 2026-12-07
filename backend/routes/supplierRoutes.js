import express from "express";
import {
  addSupplierBill,
  createSupplier,
  createSupplierOrder,
  deleteSupplier,
  deleteSupplierOrderController,
  getAllSuppliers,
  updateSupplier,
  updateSupplierOrderController,
  addBillPayment,
  deleteBillPayment,
  importSuppliersController,
} from "../controllers/supplierControllers.js";
import upload from "../middleware/upload.js";

const router = express.Router();
router.post("/", createSupplier);
router.get("/", getAllSuppliers);
router.put("/:id", updateSupplier);
router.delete("/:id", deleteSupplier);
router.post("/orders", createSupplierOrder);
router.put("/orders/:orderId", updateSupplierOrderController);
router.delete("/orders/:orderId", deleteSupplierOrderController);
router.post("/orders/receive-order", addSupplierBill);
router.post("/payments", addBillPayment);
router.delete("/payments/:id", deleteBillPayment);
router.post("/upload-suppliers", upload.single("file"), importSuppliersController);
export default router;
