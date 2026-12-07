import { Field, Text, createListCollection } from "@chakra-ui/react";
import { useMemo } from "react";
import {
  SelectContent,
  SelectItem,
  SelectRoot,
  SelectTrigger,
  SelectValueText,
} from "@/components/ui/select";
import { useSystemSettings } from "@/hooks/useSystemSettings";

const BANK_PAYMENT_MODES = new Set([
  "UPI",
  "BANK_TRANSFER",
  "CHEQUE",
  "ONLINE",
  "BANK",
  "CARD",
]);

export const isBankPaymentMode = (mode?: string | null): boolean =>
  BANK_PAYMENT_MODES.has(String(mode || "").trim().toUpperCase());

interface BankAccountSelectProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  portalled?: boolean;
  required?: boolean;
  label?: string;
  placeholder?: string;
  size?: "xs" | "sm" | "md" | "lg";
}

export const BankAccountSelect = ({
  value,
  onChange,
  disabled = false,
  portalled = false,
  required = true,
  label = "BANK ACCOUNT",
  placeholder = "Select Bank Account",
  size = "sm",
}: BankAccountSelectProps) => {
  const { bankList } = useSystemSettings();

  const normalizedBanks: string[] = useMemo(
    () => (Array.isArray(bankList) ? bankList.map((b: unknown) => String(b)) : []),
    [bankList],
  );

  const bankCollection = useMemo(
    () =>
      createListCollection<{ label: string; value: string }>({
        items: normalizedBanks.map((bank) => ({
          label: bank,
          value: bank,
        })),
      }),
    [normalizedBanks],
  );

  return (
    <Field.Root required={required && normalizedBanks.length > 0}>
      <Field.Label
        fontSize="10px"
        fontWeight="700"
        color="gray.500"
        textTransform="uppercase"
        letterSpacing="wider"
      >
        {label} {required && normalizedBanks.length > 0 ? "*" : ""}
      </Field.Label>
      <SelectRoot
        size={size}
        collection={bankCollection}
        value={value ? [value] : []}
        onValueChange={(e) => onChange(e.value[0] || "")}
        disabled={disabled || normalizedBanks.length === 0}
      >
        <SelectTrigger bg="white" borderColor="gray.200">
          <SelectValueText
            placeholder={
              normalizedBanks.length === 0
                ? "No banks configured (Settings > Banks)"
                : placeholder
            }
          />
        </SelectTrigger>
        <SelectContent portalled={portalled} zIndex={2000}>
          {bankCollection.items.map((item: { label: string; value: string }) => (
            <SelectItem item={item} key={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </SelectRoot>
      {normalizedBanks.length === 0 && (
        <Text fontSize="10px" color="orange.600" mt={1}>
          Add bank accounts in Settings &gt; Banks to link non-cash payments.
        </Text>
      )}
    </Field.Root>
  );
};
