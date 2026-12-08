import {
  Box,
  Field,
  Grid,
  Input,
  Stack,
  Textarea,
  createListCollection,
  HStack,
  Flex,
} from "@chakra-ui/react";
import {
  SelectContent,
  SelectItem,
  SelectRoot,
  SelectTrigger,
  SelectValueText,
} from "@/components/ui/select";
import { CustomModal } from "@/components/ui/CustomModal";
import { useState, useMemo, useEffect } from "react";
import { getISTDateString } from "@/utils/dateUtils";
import { toast } from "@/utils/toast";
import { useSystemSettings } from "@/hooks/useSystemSettings";
import { useGetCustomersQuery, useGetSuppliersQuery } from "@/store/apiSlice";

interface FinancialVoucher {
  id?: string;
  bankName: string;
  fromAccount?: string;
  toAccount?: string;
  date: string;
  voucherType: "SALES_RECEIPT" | "PURCHASE_PAYMENT" | "CONTRA" | "EXPENSE";
  transactionSide: "DEBIT" | "CREDIT";
  amount: string;
  paymentMode: "CASH" | "UPI" | "CHEQUE" | "BANK_TRANSFER";
  chequeStatus?: "PENDING" | "CLEARED" | "BOUNCED";
  chequeDate?: string;
  chequePartyBank?: string;
  referenceNo: string;
  particulars: string;
  narration: string;
  relatedEntityType?: string;
  relatedEntityId?: string | null;
}

const DEFAULT_VOUCHER_STATE: FinancialVoucher = {
  bankName: "",
  fromAccount: "CASH",
  toAccount: "",
  date: getISTDateString(new Date()),
  voucherType: "SALES_RECEIPT",
  transactionSide: "CREDIT",
  amount: "",
  paymentMode: "BANK_TRANSFER",
  chequeStatus: "PENDING",
  chequeDate: getISTDateString(new Date()),
  chequePartyBank: "",
  referenceNo: "",
  particulars: "",
  narration: "",
  relatedEntityType: "NONE",
  relatedEntityId: null,
};

export const AccountingVoucherModal = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  mode: initialMode = "add",
}: any) => {
  const { bankList } = useSystemSettings();

  const [formData, setFormData] = useState<FinancialVoucher>({
    ...DEFAULT_VOUCHER_STATE,
    date: getISTDateString(new Date()),
    chequeDate: getISTDateString(new Date()),
  });

  const [currentMode, setCurrentMode] = useState(initialMode);
  const [bankSearch, setBankSearch] = useState("");
  const isView = currentMode === "view";

  useEffect(() => {
    if (isOpen) {
      setCurrentMode(initialMode);
      if (initialData) {
        setFormData({
          ...DEFAULT_VOUCHER_STATE,
          ...initialData,
          amount: initialData.amount?.toString() || "",
          date: getISTDateString(initialData.voucherDate),
          chequeDate: initialData.chequeDate
            ? getISTDateString(initialData.chequeDate)
            : getISTDateString(initialData.voucherDate),
          chequeStatus: initialData.chequeStatus || "PENDING",
          chequePartyBank: initialData.chequePartyBank || "",
        });
      } else {
        const today = getISTDateString(new Date());
        setFormData({
          ...DEFAULT_VOUCHER_STATE,
          date: today,
          chequeDate: today,
        });
      }
    }
  }, [isOpen, initialData, initialMode]);

  const bankCollection = useMemo(() => {
    const filtered = bankList.filter((b: string) =>
      b.toLowerCase().includes(bankSearch.toLowerCase()),
    );
    return createListCollection({
      items: filtered.map((b: string) => ({ label: b, value: b })),
    });
  }, [bankList, bankSearch]);

  const contraAccountCollection = useMemo(() => {
    return createListCollection({
      items: [
        { label: "Cash in Hand (CASH)", value: "CASH" },
        ...bankList.map((b: string) => ({ label: b, value: b })),
      ],
    });
  }, [bankList]);

  const isPairedContra =
    formData.voucherType === "CONTRA" &&
    (currentMode === "add" || Boolean(initialData?.contraPairId));

  const isCashMode = !isPairedContra && formData.paymentMode === "CASH";

  const voucherTypes = useMemo(() => {
    const items =
      formData.transactionSide === "DEBIT"
        ? [
            { label: "Purchase Payment", value: "PURCHASE_PAYMENT" },
            { label: "Expense", value: "EXPENSE" },
            { label: "Contra Entry (Cash <-> Bank)", value: "CONTRA" },
          ]
        : [
            { label: "Sales Receipt", value: "SALES_RECEIPT" },
            { label: "Contra Entry (Cash <-> Bank)", value: "CONTRA" },
          ];
    return createListCollection({ items });
  }, [formData.transactionSide]);

  const paymentModes = createListCollection({
    items: [
      { label: "Cash", value: "CASH" },
      { label: "UPI", value: "UPI" },
      { label: "Cheque", value: "CHEQUE" },
      { label: "Bank Transfer", value: "BANK_TRANSFER" },
    ],
  });

  const chequeStatusCollection = createListCollection({
    items: [
      { label: "Pending Clearance", value: "PENDING" },
      { label: "Cleared", value: "CLEARED" },
    ],
  });

  const validateVoucher = (data: FinancialVoucher) => {
    const errors: string[] = [];
    if (isPairedContra) {
      if (!data.fromAccount) errors.push("Select From Account");
      if (!data.toAccount) errors.push("Select To Account");
      if (data.fromAccount && data.toAccount && data.fromAccount === data.toAccount) {
        errors.push("From Account and To Account must be different");
      }
    } else if (data.paymentMode !== "CASH" && !data.bankName) {
      errors.push("Bank Account selection is mandatory for non-cash payments");
    }
    if (!data.date) errors.push("Date is required");

    const amt = parseFloat(data.amount);
    if (!data.amount || isNaN(amt) || amt <= 0)
      errors.push("Valid Amount is required");

    if (!isPairedContra && data.paymentMode !== "CASH" && !data.referenceNo?.trim()) {
      errors.push(`Reference No / Cheque No / UTR is mandatory for ${data.paymentMode}`);
    }

    return { isValid: errors.length === 0, error: errors[0] || null };
  };

  const handleConfirm = () => {
    if (isView) {
      onClose();
      return;
    }
    const validation = validateVoucher(formData);
    if (!validation.isValid) {
      toast.error(validation.error || "Validation failed");
      return;
    }
    const payload: any = {
      ...formData,
      bankName: isCashMode ? "CASH" : formData.bankName,
      amount: parseFloat(formData.amount),
      referenceNo: formData.referenceNo?.trim() || (isCashMode ? "CASH" : "N/A"),
    };
    if (!isPairedContra) {
      delete payload.fromAccount;
      delete payload.toAccount;
    }
    if (formData.paymentMode !== "CHEQUE") {
      delete payload.chequeStatus;
      delete payload.chequeDate;
      delete payload.chequePartyBank;
    }
    onSubmit(payload);
  };

  const handleSideChange = (side: "DEBIT" | "CREDIT") => {
    if (isView) return;
    const defaultType = side === "DEBIT" ? "PURCHASE_PAYMENT" : "SALES_RECEIPT";
    setFormData({
      ...formData,
      transactionSide: side,
      voucherType: defaultType,
    });
  };

  const { data: customers = [] } = useGetCustomersQuery(undefined, { skip: formData.relatedEntityType !== 'CUSTOMER' });
  const { data: suppliers = [] } = useGetSuppliersQuery(undefined, { skip: formData.relatedEntityType !== 'SUPPLIER' });

  const entityTypes = createListCollection({
    items: [
      { label: "None", value: "NONE" },
      { label: "Customer", value: "CUSTOMER" },
      { label: "Supplier", value: "SUPPLIER" },
    ]
  });

  const getEntityCollection = () => {
    if (formData.relatedEntityType === 'CUSTOMER') {
      return createListCollection({ items: customers.map((c: any) => ({ label: c.name, value: c.id })) as any[] });
    }
    if (formData.relatedEntityType === 'SUPPLIER') {
      return createListCollection({ items: suppliers.map((s: any) => ({ label: s.name, value: s.id })) as any[] });
    }
    return createListCollection({ items: [] as any[] });
  };

  return (
    <CustomModal
      title={
        isView
          ? "Voucher Details"
          : currentMode === "edit"
            ? "Edit Voucher"
            : "New Voucher Entry"
      }
      open={isOpen}
      onOpenChange={onClose}
      onConfirm={handleConfirm}
      confirmLabel={
        isView ? "Close" : currentMode === "edit" ? "Update Entry" : "Add Entry"
      }
      width="xl"
      mode={currentMode}
      onEditClick={initialData?.sourceModule ? undefined : () => setCurrentMode("edit")}
    >
      <Stack gap={6}>
        <Flex justify="center" p={1} bg="gray.100" borderRadius="lg">
          <HStack gap={0} width="full">
            {(["DEBIT", "CREDIT"] as const).map((side) => (
              <Box
                key={side}
                as="button"
                flex="1"
                py={2}
                borderRadius="md"
                fontSize="sm"
                fontWeight="bold"
                bg={
                  formData.transactionSide === side
                    ? side === "DEBIT"
                      ? "red.500"
                      : "green.500"
                    : "transparent"
                }
                color={formData.transactionSide === side ? "white" : "gray.600"}
                onClick={() => handleSideChange(side)}
                transition="all 0.2s"
                cursor={isView ? "default" : "pointer"}
              >
                {side} ({side === "DEBIT" ? "Dr" : "Cr"})
              </Box>
            ))}
          </HStack>
        </Flex>

        <Grid templateColumns="repeat(2, 1fr)" gap={4}>
          {isPairedContra ? (
            <>
              <Field.Root>
                <Field.Label fontSize="xs" fontWeight="bold">
                  From Account (Paid From) *
                </Field.Label>
                <SelectRoot
                  size="sm"
                  collection={contraAccountCollection}
                  value={formData.fromAccount ? [formData.fromAccount] : []}
                  onValueChange={(e) => {
                    if (e.value[0]) {
                      setFormData({ ...formData, fromAccount: e.value[0] });
                    }
                  }}
                  disabled={isView}
                >
                  <SelectTrigger>
                    <SelectValueText placeholder="Select Source Account" />
                  </SelectTrigger>
                  <SelectContent portalled={false}>
                    {contraAccountCollection.items.map((acc: any) => (
                      <SelectItem item={acc} key={acc.value}>
                        {acc.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectRoot>
              </Field.Root>

              <Field.Root>
                <Field.Label fontSize="xs" fontWeight="bold">
                  To Account (Deposited Into) *
                </Field.Label>
                <SelectRoot
                  size="sm"
                  collection={contraAccountCollection}
                  value={formData.toAccount ? [formData.toAccount] : []}
                  onValueChange={(e) => {
                    if (e.value[0]) {
                      setFormData({ ...formData, toAccount: e.value[0] });
                    }
                  }}
                  disabled={isView}
                >
                  <SelectTrigger>
                    <SelectValueText placeholder="Select Destination Account" />
                  </SelectTrigger>
                  <SelectContent portalled={false}>
                    {contraAccountCollection.items.map((acc: any) => (
                      <SelectItem item={acc} key={acc.value}>
                        {acc.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </SelectRoot>
              </Field.Root>
            </>
          ) : isCashMode ? (
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold">
                Account
              </Field.Label>
              <Input
                size="sm"
                value="Cash in Hand (CASH)"
                readOnly
                variant="subtle"
                fontWeight="semibold"
              />
            </Field.Root>
          ) : (
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold">
                Select Bank Account *
              </Field.Label>
              <SelectRoot
                size="sm"
                collection={bankCollection}
                value={formData.bankName ? [formData.bankName] : []}
                onValueChange={(e) => {
                  if (e.value[0]) {
                    setFormData({ ...formData, bankName: e.value[0] });
                  }
                }}
                disabled={isView}
              >
                <SelectTrigger>
                  <SelectValueText placeholder="Choose Bank Account" />
                </SelectTrigger>
                <SelectContent portalled={false}>
                  <Box p={2}>
                    <Input
                      placeholder="Search bank..."
                      size="xs"
                      value={bankSearch}
                      onChange={(e) => setBankSearch(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                    />
                  </Box>
                  {bankCollection.items.map((bank: any) => (
                    <SelectItem item={bank} key={bank.value}>
                      {bank.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </SelectRoot>
            </Field.Root>
          )}

          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold">
              Date *
            </Field.Label>
            <Input
              size="sm"
              type="date"
              value={formData.date}
              onChange={(e) =>
                setFormData({ ...formData, date: e.target.value })
              }
              readOnly={isView}
              variant={isView ? "subtle" : "outline"}
            />
          </Field.Root>
        </Grid>

        {!isPairedContra && (
          <Grid templateColumns="repeat(2, 1fr)" gap={4}>
          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold">
              Related Entity Type
            </Field.Label>
            <SelectRoot
              size="sm"
              collection={entityTypes}
              value={[formData.relatedEntityType || "NONE"]}
              onValueChange={(e) => {
                setFormData({ ...formData, relatedEntityType: e.value[0], relatedEntityId: null });
              }}
              disabled={isView}
            >
              <SelectTrigger>
                <SelectValueText placeholder="Select Entity Type" />
              </SelectTrigger>
              <SelectContent>
                {entityTypes.items.map((t) => (
                  <SelectItem item={t} key={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </SelectRoot>
          </Field.Root>

          {formData.relatedEntityType !== "NONE" && (
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold">
                Select {formData.relatedEntityType === "CUSTOMER" ? "Customer" : "Supplier"}
              </Field.Label>
              <SelectRoot
                size="sm"
                collection={getEntityCollection()}
                value={formData.relatedEntityId ? [formData.relatedEntityId] : []}
                onValueChange={(e) => {
                  setFormData({ ...formData, relatedEntityId: e.value[0] });
                }}
                disabled={isView || getEntityCollection().items.length === 0}
              >
                <SelectTrigger>
                  <SelectValueText placeholder="Select Entity" />
                </SelectTrigger>
                <SelectContent portalled={false} maxH="200px">
                  {getEntityCollection().items.map((e: any) => (
                    <SelectItem item={e} key={e.value}>
                      {e.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </SelectRoot>
            </Field.Root>
          )}
        </Grid>
        )}

        <Grid templateColumns="repeat(2, 1fr)" gap={4}>
          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold">
              Voucher Type *
            </Field.Label>
            <SelectRoot
              size="sm"
              collection={voucherTypes}
              value={[formData.voucherType]}
              onValueChange={(e) =>
                setFormData({ ...formData, voucherType: e.value[0] as any })
              }
              disabled={isView}
            >
              <SelectTrigger>
                <SelectValueText placeholder="Select Type" />
              </SelectTrigger>
              <SelectContent>
                {voucherTypes.items.map((t) => (
                  <SelectItem item={t} key={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </SelectRoot>
          </Field.Root>

          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold">
              Payment Mode *
            </Field.Label>
            <SelectRoot
              size="sm"
              collection={paymentModes}
              value={[formData.paymentMode]}
              onValueChange={(e) =>
                setFormData({ ...formData, paymentMode: e.value[0] as any })
              }
              disabled={isView}
            >
              <SelectTrigger>
                <SelectValueText placeholder="Select Mode" />
              </SelectTrigger>
              <SelectContent>
                {paymentModes.items.map((m) => (
                  <SelectItem item={m} key={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </SelectRoot>
          </Field.Root>
        </Grid>

        <Grid templateColumns="repeat(2, 1fr)" gap={4}>
          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold">
              Amount (₹) *
            </Field.Label>
            <Input
              size="sm"
              type="number"
              value={formData.amount}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "" || Number(val) >= 0)
                  setFormData({ ...formData, amount: val });
              }}
              onWheel={(e) => (e.target as HTMLInputElement).blur()}
              readOnly={isView}
              variant={isView ? "subtle" : "outline"}
              fontWeight="bold"
              color={
                formData.transactionSide === "CREDIT" ? "green.600" : "red.600"
              }
            />
          </Field.Root>

          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold">
              {formData.paymentMode === "CHEQUE"
                ? "Cheque No"
                : "Ref No / UTR / Slip No"}{" "}
              {!isPairedContra && formData.paymentMode !== "CASH" && !isView && "*"}
            </Field.Label>
            <Input
              size="sm"
              placeholder={
                formData.paymentMode === "CHEQUE"
                  ? "Enter cheque number"
                  : "Enter reference number"
              }
              value={formData.referenceNo}
              onChange={(e) =>
                setFormData({ ...formData, referenceNo: e.target.value })
              }
              readOnly={isView}
              variant={isView ? "subtle" : "outline"}
            />
          </Field.Root>
        </Grid>

        {!isPairedContra && formData.paymentMode === "CHEQUE" && (
          <Grid templateColumns="repeat(3, 1fr)" gap={4} p={3} bg="orange.50/50" borderRadius="lg" borderWidth="1px" borderColor="orange.200">
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold">
                Cheque Date
              </Field.Label>
              <Input
                size="sm"
                type="date"
                value={formData.chequeDate || formData.date}
                onChange={(e) =>
                  setFormData({ ...formData, chequeDate: e.target.value })
                }
                readOnly={isView}
              />
            </Field.Root>
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold">
                Party / Drawer Bank
              </Field.Label>
              <Input
                size="sm"
                placeholder="e.g. SBI / ICICI"
                value={formData.chequePartyBank || ""}
                onChange={(e) =>
                  setFormData({ ...formData, chequePartyBank: e.target.value })
                }
                readOnly={isView}
              />
            </Field.Root>
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold">
                Cheque Status
              </Field.Label>
              <SelectRoot
                size="sm"
                collection={chequeStatusCollection}
                value={[formData.chequeStatus || "PENDING"]}
                onValueChange={(e) =>
                  setFormData({ ...formData, chequeStatus: e.value[0] as any })
                }
                disabled={isView}
              >
                <SelectTrigger>
                  <SelectValueText />
                </SelectTrigger>
                <SelectContent>
                  {chequeStatusCollection.items.map((item) => (
                    <SelectItem item={item} key={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </SelectRoot>
            </Field.Root>
          </Grid>
        )}

        <Field.Root>
          <Field.Label fontSize="xs" fontWeight="bold">
            Particulars
          </Field.Label>
          <Input
            size="sm"
            placeholder="e.g. Received from Client X"
            value={formData.particulars}
            onChange={(e) =>
              setFormData({ ...formData, particulars: e.target.value })
            }
            readOnly={isView}
            variant={isView ? "subtle" : "outline"}
          />
        </Field.Root>

        <Field.Root>
          <Field.Label fontSize="xs" fontWeight="bold">
            Narration
          </Field.Label>
          <Textarea
            size="sm"
            rows={3}
            placeholder="Additional details..."
            value={formData.narration}
            onChange={(e) =>
              setFormData({ ...formData, narration: e.target.value })
            }
            readOnly={isView}
            variant={isView ? "subtle" : "outline"}
          />
        </Field.Root>
      </Stack>
    </CustomModal>
  );
};
