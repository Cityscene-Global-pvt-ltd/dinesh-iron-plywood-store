import {
  Box,
  Badge,
  Button,
  Flex,
  Grid,
  HStack,
  Input,
  Stack,
  Text,
  createListCollection,
} from "@chakra-ui/react";
import { useMemo, useState } from "react";
import {
  SelectContent,
  SelectItem,
  SelectRoot,
  SelectTrigger,
  SelectValueText,
} from "@/components/ui/select";
import { BankAccountSelect, isBankPaymentMode } from "@/components/ui/BankAccountSelect";
import { toast } from "@/utils/toast";
import {
  PaymentSplitItem,
  createEmptyPaymentSplit,
  sumPaymentSplits,
} from "@/utils/paymentSplits";

interface SupplierOption {
  id: string;
  name?: string;
  mobile?: string;
}

interface SalePaymentSplitsEditorProps {
  splits: PaymentSplitItem[];
  onChange: (nextSplits: PaymentSplitItem[]) => void;
  suppliers: SupplierOption[];
  maxTotal: number;
  disabled?: boolean;
  maxSplits?: number;
  addButtonLabel?: string;
  defaultDate?: string;
}

const recipientCollection = createListCollection({
  items: [
    { label: "Our Store (Bank / Cash)", value: "STORE" },
    { label: "Direct to Supplier", value: "SUPPLIER" },
  ],
});

const modeCollection = createListCollection({
  items: [
    { label: "Cash", value: "CASH" },
    { label: "UPI", value: "UPI" },
    { label: "Bank Transfer", value: "BANK_TRANSFER" },
    { label: "Cheque", value: "CHEQUE" },
  ],
});

export const SalePaymentSplitsEditor = ({
  splits,
  onChange,
  suppliers,
  maxTotal,
  disabled = false,
  maxSplits = 2,
  addButtonLabel = "+ Split Payment (Y)",
  defaultDate,
}: SalePaymentSplitsEditorProps) => {
  const [supplierSearch, setSupplierSearch] = useState("");

  const supplierCollection = useMemo(() => {
    const query = supplierSearch.toLowerCase();
    const filtered = (suppliers || []).filter(
      (s) =>
        (s.name || "").toLowerCase().includes(query) ||
        (s.mobile || "").includes(supplierSearch),
    );
    return createListCollection<{ label: string; value: string; mobile: string }>({
      items: filtered.map((s) => ({
        label: String(s.name || "Supplier"),
        value: String(s.id),
        mobile: String(s.mobile || ""),
      })),
    });
  }, [suppliers, supplierSearch]);

  const totalEntered = sumPaymentSplits(splits);

  const updateRow = (index: number, patch: Partial<PaymentSplitItem>) => {
    const next = splits.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
    onChange(next);
  };

  const handleAmountChange = (index: number, raw: string) => {
    if (raw === "") {
      updateRow(index, { amount: "" });
      return;
    }
    const parsed = Math.round(parseFloat(raw) * 100) / 100;
    if (Number.isNaN(parsed) || parsed < 0) return;

    const otherSum = splits.reduce(
      (sum, item, idx) => (idx === index ? sum : sum + (Number(item.amount) || 0)),
      0,
    );
    const maxForRow = Math.max(0, Math.round((maxTotal - otherSum) * 100) / 100);
    if (parsed > maxForRow) {
      toast.warning(`Amount cannot exceed remaining payable (₹${maxForRow})`);
      updateRow(index, { amount: maxForRow });
      return;
    }
    updateRow(index, { amount: parsed });
  };

  return (
    <Stack gap={3} gridColumn="span 2">
      {splits.map((split, index) => {
        const isSupplier = split.recipientType === "SUPPLIER";
        const showBankSelect = !isSupplier && isBankPaymentMode(split.paymentMode);
        const amt = Number(split.amount) || 0;

        return (
          <Box
            key={index}
            p={3}
            bg={isSupplier ? "purple.50/60" : "white"}
            borderRadius="lg"
            border="1px solid"
            borderColor={isSupplier ? "purple.200" : "gray.200"}
          >
            <Flex justify="space-between" align="center" mb={2.5}>
              <HStack gap={2}>
                <Badge
                  size="sm"
                  colorPalette={isSupplier ? "purple" : "blue"}
                  variant="subtle"
                >
                  {splits.length === 1
                    ? "Payment Entry"
                    : index === 0
                      ? "Part 1 (X)"
                      : `Part ${index + 1}${index === 1 ? " (Y)" : ""}`}
                </Badge>
                {isSupplier && (
                  <Text fontSize="2xs" color="purple.700" fontWeight="medium">
                    Credits Supplier directly (skips Store Bank)
                  </Text>
                )}
              </HStack>
              {!disabled && index > 0 && (
                <Button
                  size="2xs"
                  variant="ghost"
                  colorPalette="red"
                  onClick={() => onChange(splits.filter((_, idx) => idx !== index))}
                >
                  Remove
                </Button>
              )}
            </Flex>

            <Grid templateColumns="repeat(2, 1fr)" gap={3}>
              <Box>
                <Text fontSize="10px" fontWeight="bold" color="gray.600" mb={1}>
                  PAID TO
                </Text>
                <SelectRoot
                  size="sm"
                  collection={recipientCollection}
                  value={[split.recipientType]}
                  disabled={disabled}
                  onValueChange={(e) => {
                    const nextType = (e.value[0] as "STORE" | "SUPPLIER") || "STORE";
                    updateRow(index, {
                      recipientType: nextType,
                      bankName: nextType === "STORE" ? split.bankName : "",
                      supplierId: nextType === "SUPPLIER" ? split.supplierId : "",
                      paymentMode:
                        nextType === "SUPPLIER" && split.paymentMode === "CASH"
                          ? "UPI"
                          : split.paymentMode,
                    });
                  }}
                >
                  <SelectTrigger bg="white">
                    <SelectValueText />
                  </SelectTrigger>
                  <SelectContent portalled={false}>
                    {recipientCollection.items.map((item) => (
                      <SelectItem key={item.value} item={item}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectRoot>
              </Box>

              <Box>
                <Text fontSize="10px" fontWeight="bold" color="gray.600" mb={1}>
                  AMOUNT (₹)
                </Text>
                <Input
                  size="sm"
                  type="number"
                  bg="white"
                  readOnly={disabled}
                  value={split.amount === "" || split.amount === 0 ? "" : split.amount}
                  placeholder="0"
                  min={0}
                  onChange={(e) => handleAmountChange(index, e.target.value)}
                  onWheel={(e) => (e.target as HTMLInputElement).blur()}
                  onKeyDown={(e) =>
                    ["e", "E", "+", "-"].includes(e.key) && e.preventDefault()
                  }
                />
              </Box>

              <Box>
                <Text fontSize="10px" fontWeight="bold" color="gray.600" mb={1}>
                  PAYMENT MODE
                </Text>
                <SelectRoot
                  size="sm"
                  collection={modeCollection}
                  value={[split.paymentMode || "CASH"]}
                  disabled={disabled}
                  onValueChange={(e) => {
                    const nextMode = e.value[0] || "CASH";
                    updateRow(index, {
                      paymentMode: nextMode,
                      bankName: isBankPaymentMode(nextMode) ? split.bankName : "",
                    });
                  }}
                >
                  <SelectTrigger bg="white">
                    <SelectValueText />
                  </SelectTrigger>
                  <SelectContent portalled={false}>
                    {modeCollection.items.map((m) => (
                      <SelectItem key={m.value} item={m}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectRoot>
              </Box>

              <Box>
                <Text fontSize="10px" fontWeight="bold" color="gray.600" mb={1}>
                  REF / UTR NO.{" "}
                  {split.paymentMode !== "CASH" && amt > 0 && (
                    <Text as="span" color="red.500">
                      *
                    </Text>
                  )}
                </Text>
                <Input
                  size="sm"
                  bg="white"
                  readOnly={disabled}
                  placeholder={split.paymentMode === "CASH" ? "Optional / N/A" : "Enter Ref / UTR"}
                  value={split.referenceNumber}
                  onChange={(e) =>
                    updateRow(index, { referenceNumber: e.target.value })
                  }
                />
              </Box>

              {showBankSelect && (
                <Box gridColumn="span 2">
                  <BankAccountSelect
                    value={split.bankName || ""}
                    onChange={(val) => updateRow(index, { bankName: val })}
                    disabled={disabled}
                    required={amt > 0}
                  />
                </Box>
              )}

              {isSupplier && (
                <Box gridColumn="span 2">
                  <Text fontSize="10px" fontWeight="bold" color="purple.700" mb={1}>
                    SELECT SUPPLIER *
                  </Text>
                  <SelectRoot
                    size="sm"
                    collection={supplierCollection}
                    value={split.supplierId ? [split.supplierId] : []}
                    disabled={disabled}
                    onValueChange={(e) => {
                      if (e.value[0]) {
                        updateRow(index, { supplierId: e.value[0] });
                      }
                    }}
                  >
                    <SelectTrigger bg="white" borderColor="purple.200">
                      <SelectValueText placeholder="Choose supplier receiving this payment..." />
                    </SelectTrigger>
                    <SelectContent portalled={false}>
                      <Box p={2}>
                        <Input
                          placeholder="Search supplier name or mobile..."
                          size="xs"
                          value={supplierSearch}
                          onChange={(e) => setSupplierSearch(e.target.value)}
                          onKeyDown={(e) => e.stopPropagation()}
                        />
                      </Box>
                      {supplierCollection.items.map((sup) => (
                        <SelectItem key={sup.value} item={sup}>
                          <Stack gap={0}>
                            <Text fontSize="xs" fontWeight="medium" textTransform="capitalize">
                              {sup.label}
                            </Text>
                            {sup.mobile && (
                              <Text fontSize="2xs" color="gray.500">
                                {sup.mobile}
                              </Text>
                            )}
                          </Stack>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </SelectRoot>
                </Box>
              )}
            </Grid>
          </Box>
        );
      })}

      {(!disabled && splits.length < maxSplits) || splits.length > 1 ? (
        <Flex justify="space-between" align="center">
          {!disabled && splits.length < maxSplits ? (
            <Button
              size="xs"
              variant="outline"
              colorPalette="brand"
              onClick={() =>
                onChange([...splits, createEmptyPaymentSplit(defaultDate)])
              }
            >
              {addButtonLabel}
            </Button>
          ) : (
            <Box />
          )}
          {splits.length > 1 && (
            <Text fontSize="xs" fontWeight="bold" color="green.700">
              Total Paid: ₹{totalEntered.toFixed(2)}
            </Text>
          )}
        </Flex>
      ) : null}
    </Stack>
  );
};
