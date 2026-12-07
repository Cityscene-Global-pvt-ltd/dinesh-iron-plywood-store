import { v4 as uuidv4 } from "uuid";
import * as repo from "../repositories/referenceRepo.js";
import { toCamelCase } from "../utils/formatter.js";
import {
  processNewNotification,
  removeRelatedNotifications,
} from "../services/notificationServices.js";
import { emitGlobalUpdate } from "../socket.js";
import { parseNum, parseUploadedSpreadsheet } from "../utils/spreadsheetImport.js";

export const getFormattedReferences = async () => {
  const references = await repo.fetchAllReferencesDB();
  return toCamelCase(references);
};

export const createNewReference = async (data, creator, user) => {
  const isSuperAdminAction = user.role === "SUPER_ADMIN";
  const id = uuidv4();

  const referenceData = {
    id,
    referenceNumber: data.referenceNumber,
    name: data.name,
    email: data.email || null,
    mobile: data.mobile,
    address: data.address || null,
    points: data.points || 0,
    redeemedPoints: data.redeemedPoints || 0,
    status: data.status || "Active",
    remarks: data.remarks || null,
    creator,
  };

  await repo.insertReferenceDB(referenceData);

  emitGlobalUpdate(["References"]);

  let targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];
  if (!isSuperAdminAction) {
    targets.push({ target_type: "ROLE", target_value: "ADMIN" });
  }

  await processNewNotification(
    {
      type: "NEW_REFERENCE",
      title: "New Reference Added",
      message: `${referenceData.name} has been added as a new reference by ${user.name} (${user.role}).`,
      reference_module: "references",
      reference_id: id,
    },
    targets,
  );

  return id;
};

export const modifyReference = async (id, data, user) => {
  const isSuperAdminAction = user.role === "SUPER_ADMIN";
  const oldRef = await repo.getReferenceByIdDB(id);
  if (!oldRef) throw new Error("REFERENCE_NOT_FOUND");

  const updateData = {
    name: data.name,
    email: data.email || null,
    mobile: data.mobile,
    address: data.address || null,
    points: data.points !== undefined ? data.points : oldRef.points,
    redeemedPoints: data.redeemedPoints !== undefined ? data.redeemedPoints : oldRef.redeemed_points,
    status: data.status || "Active",
    remarks: data.remarks || null,
  };

  await repo.updateReferenceDB(id, updateData);

  emitGlobalUpdate(["References"]);

  let changes = [];
  if (oldRef.name !== updateData.name) {
    changes.push(`Name: ${oldRef.name} -> ${updateData.name}`);
  }
  if (oldRef.status !== updateData.status) {
    changes.push(`Status: ${oldRef.status} -> ${updateData.status}`);
  }
  if (oldRef.mobile !== updateData.mobile) {
    changes.push(`Mobile: ${oldRef.mobile} -> ${updateData.mobile}`);
  }

  if (changes.length > 0) {
    let targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];
    if (!isSuperAdminAction) {
      targets.push({ target_type: "ROLE", target_value: "ADMIN" });
    }

    await processNewNotification(
      {
        type: "REFERENCE_UPDATED",
        title: "Reference Modified",
        message: `${user.name} (${user.role}) updated ${oldRef.name}. Changes: ${changes.join(", ")}`,
        reference_module: "references",
        reference_id: id,
      },
      targets,
    );
  }
};

export const removeReference = async (id, user) => {
  const isSuperAdminAction = user?.role === "SUPER_ADMIN";
  const oldRef = await repo.getReferenceByIdDB(id);
  if (!oldRef) throw new Error("REFERENCE_NOT_FOUND");

  await repo.deleteReferenceDB(id);
  await removeRelatedNotifications(id, "references");

  emitGlobalUpdate(["References"]);

  let targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];
  if (!isSuperAdminAction) {
    targets.push({ target_type: "ROLE", target_value: "ADMIN" });
  }

  await processNewNotification(
    {
      type: "REFERENCE_DELETED",
      title: "Reference Deleted",
      message: `Reference profile of ${oldRef.name} was deleted by ${user.name} (${user.role}).`,
      reference_module: "references",
      reference_id: id,
    },
    targets,
  );
};

export const redeemPoints = async (referenceId, data, user) => {
  const points = Number(data.points);
  if (!points || points <= 0) {
    throw new Error("Points to redeem must be greater than 0");
  }

  const amount = Number(
    data.amount !== undefined
      ? data.amount
      : Math.round(points / 1000) * 1000,
  );
  const redemptionId = uuidv4();

  const redemptionPayload = {
    id: redemptionId,
    referenceId,
    points,
    amount,
    paymentMode: data.paymentMode || "CASH",
    bankName: data.bankName || null,
    referenceNo: data.referenceNo || null,
    notes: data.notes || null,
    redemptionDate: data.redemptionDate || new Date().toISOString().split("T")[0],
    createdBy: user?.name || user?.id || "Admin",
    userId: user?.id || user?.userId || "SYSTEM",
  };

  const result = await repo.redeemReferencePointsTx(redemptionPayload);

  emitGlobalUpdate(["References", "Accounting"]);

  const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];
  if (user?.role !== "SUPER_ADMIN") {
    targets.push({ target_type: "ROLE", target_value: "ADMIN" });
  }

  await processNewNotification(
    {
      type: "REFERENCE_REDEEMED",
      title: "Points Redeemed",
      message: `${result.referenceName} redeemed ${points} points (₹${amount.toFixed(2)}) via ${redemptionPayload.paymentMode}. Processed by ${user?.name || "Admin"}.`,
      reference_module: "references",
      reference_id: referenceId,
    },
    targets,
  );

  return result;
};

export const getReferenceRedemptions = async (referenceId) => {
  const redemptions = await repo.getRedemptionsByReferenceIdDB(referenceId);
  return toCamelCase(redemptions);
};

export const getAllRedemptions = async () => {
  const redemptions = await repo.getAllRedemptionsDB();
  return toCamelCase(redemptions);
};

export const cancelRedemption = async (redemptionId, user) => {
  const reverted = await repo.deleteRedemptionTx(redemptionId);
  emitGlobalUpdate(["References", "Accounting"]);

  const targets = [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }];
  if (user?.role !== "SUPER_ADMIN") {
    targets.push({ target_type: "ROLE", target_value: "ADMIN" });
  }

  await processNewNotification(
    {
      type: "REDEMPTION_CANCELLED",
      title: "Redemption Reverted",
      message: `Redemption of ${reverted.points} points was reverted by ${user?.name || "Admin"}. Points restored.`,
      reference_module: "references",
      reference_id: reverted.reference_id,
    },
    targets,
  );

  return reverted;
};

export const bulkImportReferences = async (file, user) => {
  const { ext, rows } = parseUploadedSpreadsheet(file, [
    "Name",
    "Reference Name",
    "Referrer Name",
    "Reference Number",
    "Mobile",
  ]);

  const existingRows = await repo.getExistingReferenceKeysDB();
  const seenMobiles = new Set(
    existingRows.map((r) => String(r.mobile || "").trim()).filter(Boolean),
  );
  const seenRefNos = new Set(
    existingRows
      .map((r) => String(r.reference_number || "").trim().toUpperCase())
      .filter(Boolean),
  );

  const currentYear = new Date().getFullYear();
  const creatorId = user?.id || user?.userId || null;
  const now = new Date();
  const formattedRows = [];
  let skippedDuplicates = 0;
  let skippedInvalid = 0;

  for (const { getAny } of rows) {
    const name = String(
      getAny("Name", "Reference Name", "Referrer Name", "Full Name"),
    )
      .trim()
      .slice(0, 100);
    const mobile = String(
      getAny("Mobile", "Mobile No", "Phone", "Phone No", "Contact", "Contact No"),
    )
      .trim()
      .slice(0, 20);

    if (!name || !mobile) {
      skippedInvalid++;
      continue;
    }

    if (seenMobiles.has(mobile)) {
      skippedDuplicates++;
      continue;
    }

    let refNo = String(
      getAny("Reference Number", "Reference No", "Ref No", "Ref Number", "Code"),
    )
      .trim()
      .toUpperCase()
      .slice(0, 50);

    if (refNo && seenRefNos.has(refNo)) {
      skippedDuplicates++;
      continue;
    }

    if (!refNo) {
      do {
        const rand = Math.floor(1000 + Math.random() * 9000);
        refNo = `REF-${currentYear}-${rand}`;
      } while (seenRefNos.has(refNo));
    }

    seenMobiles.add(mobile);
    seenRefNos.add(refNo);

    const email = String(getAny("Email", "Email ID", "Mail")).trim().slice(0, 150) || null;
    const address = String(getAny("Address", "Location", "City")).trim() || null;
    const points = Math.max(0, Math.round(parseNum(getAny("Points", "Total Points", "Reward Points"), 0)));
    const redeemedPoints = Math.max(
      0,
      Math.round(parseNum(getAny("Redeemed Points", "Redeemed"), 0)),
    );
    const statusRaw = String(getAny("Status")).trim().toLowerCase();
    const status = statusRaw === "inactive" ? "Inactive" : "Active";
    const remarks = String(getAny("Remarks", "Notes", "Note")).trim() || null;

    formattedRows.push([
      uuidv4(),
      refNo,
      name,
      email,
      mobile,
      address,
      points,
      Math.min(redeemedPoints, points),
      status,
      remarks,
      creatorId,
      now,
      now,
    ]);
  }

  if (formattedRows.length === 0) {
    if (skippedDuplicates > 0) {
      throw new Error("ALL_DUPLICATES");
    }
    throw new Error("NO_VALID_ROWS");
  }

  const affectedRows = await repo.bulkInsertReferencesDB(formattedRows);
  emitGlobalUpdate(["References"]);

  await processNewNotification(
    {
      type: "BULK_IMPORT",
      title: "Bulk References Import",
      message: `${user?.name || "Admin"} (${user?.role || "USER"}) imported ${affectedRows} references via ${ext.toUpperCase()} file.`,
      reference_module: "references",
      reference_id: "BULK",
    },
    [{ target_type: "ROLE", target_value: "SUPER_ADMIN" }],
  );

  return { affectedRows, skippedDuplicates, skippedInvalid };
};
