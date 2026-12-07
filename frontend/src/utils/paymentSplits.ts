import { isBankPaymentMode } from "@/components/ui/BankAccountSelect";

export interface PaymentSplitItem {
  amount: number | "";
  recipientType: "STORE" | "SUPPLIER";
  paymentMode: string;
  bankName: string;
  supplierId: string;
  referenceNumber: string;
  paymentDate?: string;
}

export const createEmptyPaymentSplit = (defaultDate?: string): PaymentSplitItem => ({
  amount: "",
  recipientType: "STORE",
  paymentMode: "CASH",
  bankName: "",
  supplierId: "",
  referenceNumber: "",
  ...(defaultDate ? { paymentDate: defaultDate } : {}),
});

export const sumPaymentSplits = (splits: PaymentSplitItem[]): number =>
  Math.round(
    splits.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100,
  ) / 100;

export const validatePaymentSplits = (
  splits: PaymentSplitItem[],
  maxPayable: number,
  bankList: unknown[],
  requirePositiveTotal = false,
): string | null => {
  const total = sumPaymentSplits(splits);
  if (requirePositiveTotal && total <= 0) {
    return "Please enter a payment amount greater than 0";
  }
  if (total > maxPayable + 0.01) {
    return `Total payment (₹${total}) cannot exceed ₹${Math.round(maxPayable)}`;
  }

  const hasBanks = Array.isArray(bankList) && bankList.length > 0;

  for (let i = 0; i < splits.length; i++) {
    const split = splits[i];
    if (!split) continue;
    const amt = Number(split.amount) || 0;
    if (amt <= 0) continue;

    const label = splits.length > 1 ? `Split #${i + 1}` : "Payment";

    if (split.paymentMode !== "CASH" && !split.referenceNumber?.trim()) {
      return `Reference / UTR Number is required for ${label} (${split.paymentMode})`;
    }
    if (split.recipientType === "SUPPLIER" && !split.supplierId) {
      return `Please select a Supplier for ${label}`;
    }
    if (
      split.recipientType === "STORE" &&
      isBankPaymentMode(split.paymentMode) &&
      hasBanks &&
      !split.bankName
    ) {
      return `Please select a Bank Account for ${label} (${split.paymentMode})`;
    }
  }

  return null;
};

export const toPaymentSplitPayload = (
  splits: PaymentSplitItem[],
  defaultDate?: string,
) =>
  splits
    .filter((s) => (Number(s.amount) || 0) > 0)
    .map((s) => ({
      amount: Number(s.amount),
      paymentMode: s.paymentMode || "CASH",
      recipientType: s.recipientType || "STORE",
      bankName:
        s.recipientType === "STORE" && isBankPaymentMode(s.paymentMode)
          ? s.bankName || null
          : null,
      supplierId: s.recipientType === "SUPPLIER" ? s.supplierId || null : null,
      referenceNumber:
        s.paymentMode === "CASH"
          ? s.referenceNumber?.trim() || "CASH_PAYMENT"
          : s.referenceNumber.trim(),
      paymentDate: s.paymentDate || defaultDate,
    }));
