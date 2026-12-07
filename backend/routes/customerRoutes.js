import express from "express";
import {
  createCustomer,
  deleteCustomer,
  getAllCustomers,
  updateCustomer,
  mergeCustomer,
  importCustomersController,
} from "../controllers/customerControllers.js";
import upload from "../middleware/upload.js";

const router = express.Router();

router.get("/", getAllCustomers);
router.post("/", createCustomer);
router.post("/merge", mergeCustomer);
router.post("/upload-customers", upload.single("file"), importCustomersController);
router.put("/:id", updateCustomer);
router.delete("/:id", deleteCustomer);

export default router;
