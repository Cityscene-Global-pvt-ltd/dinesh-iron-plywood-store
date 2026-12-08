import { useGetSettingsQuery } from "@/store/apiSlice";
import type { ExportFormat } from "@/utils/export";

export const useSystemSettings = () => {
  const { data: allSettings } = useGetSettingsQuery();

  const parsePercentSetting = (value: unknown, fallback: number) => {
    if (value === undefined || value === null || String(value).trim() === "") {
      return fallback;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const parseJsonSetting = <T,>(value: unknown, fallback: T): T => {
    if (!value || typeof value !== "string") return fallback;
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  };

  return {
    allSettings,
    exportFormat: (allSettings?.preferred_format || "xlsx") as ExportFormat,
    referralPercent: parsePercentSetting(allSettings?.referral_percent, 5),
    minThreshold: Number(allSettings?.min_threshold || 5),
    invoiceTerms: allSettings?.invoice_terms || "",
    notificationEnabled: allSettings?.notification_enabled === "true",
    supplierCreditDays: Number(allSettings?.supplier_credit_days) || 0,
    customerCreditDays: Number(allSettings?.customer_credit_days) || 0,
    bankList: parseJsonSetting<string[]>(allSettings?.bank_list, []),
    rawBankList: allSettings?.bank_list || "[]",
    cashOpeningBalance: Number(allSettings?.cash_opening_balance) || 0,
    bankOpeningBalances: parseJsonSetting<Record<string, number>>(
      allSettings?.bank_opening_balances,
      {},
    ),
    priceInflationPercent: parsePercentSetting(
      allSettings?.inflation_percent,
      10,
    ),
  };
};
