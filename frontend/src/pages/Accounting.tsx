import {
  Box,
  HStack,
  Heading,
  Button,
  Icon,
  Badge,
  Flex,
  Text,
  Field,
  Tabs,
  createListCollection,
} from "@chakra-ui/react";
import { useState, useMemo } from "react";
import { VoucherList } from "@/components/accounting/VoucherList";
import { AccountingVoucherModal } from "@/components/accounting/AccountingVoucherModal";
import { AccountPositionTab } from "@/components/accounting/AccountPositionTab";
import { ChequeRegisterTab } from "@/components/accounting/ChequeRegisterTab";
import { PartyLedgerTab } from "@/components/accounting/PartyLedgerTab";
import { DirectSettlementsTab } from "@/components/accounting/DirectSettlementsTab";
import {
  MdAdd,
  MdOutlineAccountBalanceWallet,
  MdOutlineDownload,
} from "react-icons/md";
import {
  useGetVouchersQuery,
  useGetAccountingOverviewQuery,
  useGetDirectSettlementsQuery,
  useAddVoucherMutation,
  useUpdateVoucherMutation,
  useDeleteVoucherMutation,
  useApproveVoucherMutation,
  useUpdateChequeStatusMutation,
} from "@/store/apiSlice";
import { toast } from "@/utils/toast";
import { CustomDeleteDialog } from "@/components/ui/CustomDeleteDialog";
import SearchBar from "@/components/ui/SearchBar";
import AccountingSummaryCard from "@/components/accounting/AccountingSummaryCard";
import { DateRangeFilter } from "@/components/ui/DateRangeFilter";
import { getSafeDate } from "@/utils/dateUtils";
import {
  SelectContent,
  SelectItem,
  SelectRoot,
  SelectTrigger,
  SelectValueText,
} from "@/components/ui/select";
import { transformAccountingData } from "@/exportConfigs/accountingExport";
import { handleExport } from "@/utils/export";
import { useSystemSettings } from "@/hooks/useSystemSettings";

const computeRunningBalances = (
  rows: any[],
  openingBalance: number,
  targetAccount?: string,
) => {
  const chronological = [...rows].sort(
    (a, b) =>
      getSafeDate(a.voucherDate).getTime() - getSafeDate(b.voucherDate).getTime(),
  );
  let running = openingBalance;
  const map: Record<string, number> = {};
  for (const r of chronological) {
    const accountKey = r.bankName || "CASH";
    const matchesAccount = !targetAccount || accountKey === targetAccount;
    const isClearedOrNonCheque =
      r.paymentMode !== "CHEQUE" || r.chequeStatus === "CLEARED";
    if (matchesAccount && r.status === "APPROVED" && isClearedOrNonCheque) {
      const amt = Number(r.amount) || 0;
      if (r.transactionSide === "CREDIT") running += amt;
      else if (r.transactionSide === "DEBIT") running -= amt;
    }
    map[r.id] = Math.round(running * 100) / 100;
  }
  return map;
};

const Accounting = () => {
  const {
    exportFormat,
    bankList,
    cashOpeningBalance,
    bankOpeningBalances,
  } = useSystemSettings();

  const [activeTab, setActiveTab] = useState<string>("position");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit" | "view">("add");
  const [selectedVoucher, setSelectedVoucher] = useState<any>(undefined);
  const [voucherToDelete, setVoucherToDelete] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [tempDates, setTempDates] = useState({ start: "", end: "" });
  const [appliedDates, setAppliedDates] = useState({ start: "", end: "" });
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [modeFilter, setModeFilter] = useState<string>("ALL");
  const [sideFilter, setSideFilter] = useState<"ALL" | "DEBIT" | "CREDIT">(
    "ALL",
  );
  const [bankFilter, setBankFilter] = useState<string>("ALL");
  const [bankTabAccount, setBankTabAccount] = useState<string>("ALL_BANKS");

  const { data: vouchers = [], isLoading } = useGetVouchersQuery();
  const { data: overview, isLoading: isOverviewLoading } =
    useGetAccountingOverviewQuery();
  const { data: directSettlements = [] } = useGetDirectSettlementsQuery();

  const [addVoucher] = useAddVoucherMutation();
  const [updateVoucher] = useUpdateVoucherMutation();
  const [deleteVoucher, { isLoading: isDeleting }] = useDeleteVoucherMutation();
  const [approveVoucher] = useApproveVoucherMutation();
  const [updateChequeStatus] = useUpdateChequeStatusMutation();

  const dayBookEntries = useMemo(() => {
    return [...(vouchers || []), ...(directSettlements || [])].sort(
      (a, b) =>
        getSafeDate(b.voucherDate).getTime() - getSafeDate(a.voucherDate).getTime(),
    );
  }, [vouchers, directSettlements]);

  const applyCommonFilters = (rows: any[], accountScope?: string) => {
    const q = searchQuery.toLowerCase();
    return rows.filter((v: any) => {
      const matchesSearch =
        !q ||
        v.particulars?.toLowerCase().includes(q) ||
        v.referenceNo?.toLowerCase().includes(q) ||
        v.voucherType?.toLowerCase().includes(q) ||
        v.customerName?.toLowerCase().includes(q) ||
        v.supplierName?.toLowerCase().includes(q);

      const matchesType = typeFilter === "ALL" || v.voucherType === typeFilter;
      const matchesMode = modeFilter === "ALL" || v.paymentMode === modeFilter;
      const matchesSide =
        sideFilter === "ALL" || v.transactionSide === sideFilter;

      const vAccount = v.bankName || "CASH";
      let matchesBank = true;
      if (accountScope === "CASH") {
        matchesBank = vAccount === "CASH";
      } else if (accountScope === "BANK") {
        if (vAccount === "CASH" || vAccount === "DIRECT_TO_SUPPLIER") {
          matchesBank = false;
        } else {
          matchesBank =
            bankTabAccount === "ALL_BANKS" || vAccount === bankTabAccount;
        }
      } else {
        matchesBank = bankFilter === "ALL" || vAccount === bankFilter;
      }

      let matchesDate = true;
      if (appliedDates.start && appliedDates.end) {
        const vDate = getSafeDate(v.voucherDate).getTime();
        const start = getSafeDate(appliedDates.start);
        const end = getSafeDate(appliedDates.end);
        end.setHours(23, 59, 59, 999);
        matchesDate = vDate >= start.getTime() && vDate <= end.getTime();
      }

      return (
        matchesSearch &&
        matchesType &&
        matchesMode &&
        matchesDate &&
        matchesSide &&
        matchesBank
      );
    });
  };

  const filteredDayBook = useMemo(
    () => applyCommonFilters(dayBookEntries),
    [dayBookEntries, searchQuery, appliedDates, typeFilter, modeFilter, sideFilter, bankFilter],
  );

  const filteredCashEntries = useMemo(
    () => applyCommonFilters(vouchers, "CASH"),
    [vouchers, searchQuery, appliedDates, typeFilter, modeFilter, sideFilter],
  );

  const cashRunningMap = useMemo(
    () => computeRunningBalances(vouchers, cashOpeningBalance, "CASH"),
    [vouchers, cashOpeningBalance],
  );

  const filteredBankEntries = useMemo(
    () => applyCommonFilters(vouchers, "BANK"),
    [vouchers, searchQuery, appliedDates, typeFilter, modeFilter, sideFilter, bankTabAccount],
  );

  const selectedBankOpening =
    bankTabAccount === "ALL_BANKS"
      ? Object.values(bankOpeningBalances || {}).reduce(
          (sum: number, val: any) => sum + (Number(val) || 0),
          0,
        )
      : Number(bankOpeningBalances?.[bankTabAccount]) || 0;

  const bankRunningMap = useMemo(() => {
    if (bankTabAccount === "ALL_BANKS") return undefined;
    return computeRunningBalances(vouchers, selectedBankOpening, bankTabAccount);
  }, [vouchers, selectedBankOpening, bankTabAccount]);

  const handleAdd = () => {
    setSelectedVoucher(undefined);
    setModalMode("add");
    setModalOpen(true);
  };

  const handleEdit = (voucher: any) => {
    setSelectedVoucher(voucher);
    setModalMode("edit");
    setModalOpen(true);
  };
  const handleView = (voucher: any) => {
    setSelectedVoucher(voucher);
    setModalMode("view");
    setModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!voucherToDelete) return;
    try {
      await deleteVoucher(voucherToDelete.id).unwrap();
      toast.success("Voucher deleted successfully");
      setVoucherToDelete(null);
    } catch (error: any) {
      toast.error(error?.data?.message || "Failed to delete voucher");
    }
  };

  const handleSubmit = async (data: any) => {
    try {
      if (modalMode === "edit" && selectedVoucher) {
        await updateVoucher({ ...data, id: selectedVoucher.id }).unwrap();
        toast.success("Voucher updated successfully");
      } else {
        await addVoucher(data).unwrap();
        toast.success("Voucher posted successfully");
      }
      setModalOpen(false);
    } catch (error: any) {
      toast.error(error?.data?.message || "Operation failed");
    }
  };

  const handleApprove = async (id: string, status: string) => {
    try {
      await approveVoucher({ id, status }).unwrap();
      toast.success(`Voucher ${status.toLowerCase()} successfully`);
    } catch (error: any) {
      toast.error(error?.data?.message || "Failed to update voucher status");
    }
  };

  const handleUpdateChequeStatus = async (payload: {
    id: string;
    chequeStatus: "PENDING" | "CLEARED" | "BOUNCED";
    clearingDate?: string;
    chequeRemarks?: string;
  }) => {
    try {
      await updateChequeStatus(payload).unwrap();
      toast.success(`Cheque marked as ${payload.chequeStatus.toLowerCase()}`);
    } catch (error: any) {
      toast.error(error?.data?.message || "Failed to update cheque status");
      throw error;
    }
  };

  const handleSearch = () => {
    setAppliedDates({
      start: tempDates.start,
      end: tempDates.end,
    });
  };

  const handleClearFilters = () => {
    setTempDates({ start: "", end: "" });
    setAppliedDates({ start: "", end: "" });
    setTypeFilter("ALL");
    setModeFilter("ALL");
    setSideFilter("ALL");
    setBankFilter("ALL");
    setBankTabAccount("ALL_BANKS");
  };

  const voucherTypes = createListCollection({
    items: [
      { label: "All Types", value: "ALL" },
      { label: "Sales Receipt", value: "SALES_RECEIPT" },
      { label: "Purchase Payment", value: "PURCHASE_PAYMENT" },
      { label: "Expense", value: "EXPENSE" },
      { label: "Contra Entry", value: "CONTRA" },
      { label: "Direct Cust -> Supplier", value: "DIRECT_SETTLEMENT" },
    ],
  });

  const paymentModeCollection = createListCollection({
    items: [
      { label: "All Modes", value: "ALL" },
      { label: "Cash", value: "CASH" },
      { label: "Cheque", value: "CHEQUE" },
      { label: "UPI", value: "UPI" },
      { label: "Bank Transfer", value: "BANK_TRANSFER" },
    ],
  });

  const handleSelectAccountFromPosition = (accountKey: string) => {
    if (accountKey === "CASH") {
      setActiveTab("cash");
    } else {
      setBankTabAccount(accountKey);
      setActiveTab("bank");
    }
  };

  const renderLedgerFilterBar = (accountMode: "DAYBOOK" | "CASH" | "BANK") => (
    <>
      <Flex
        gap={4}
        mb={5}
        direction={{ base: "column", lg: "row" }}
        wrap="wrap"
        align="end"
      >
        {accountMode === "DAYBOOK" && (
          <Box minW="210px">
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold" color="gray.600" mb={1.5}>
                Account
              </Field.Label>
              <SelectRoot
                size="sm"
                collection={createListCollection({
                  items: [
                    { label: "All Accounts", value: "ALL" },
                    { label: "Cash in Hand", value: "CASH" },
                    ...bankList.map((b: string) => ({ label: b, value: b })),
                    { label: "Direct to Supplier", value: "DIRECT_TO_SUPPLIER" },
                  ],
                })}
                value={[bankFilter]}
                onValueChange={(e) => e.value[0] && setBankFilter(e.value[0])}
              >
                <SelectTrigger bg="white">
                  <SelectValueText placeholder="All Accounts" />
                </SelectTrigger>
                <SelectContent>
                  {[
                    { label: "All Accounts", value: "ALL" },
                    { label: "Cash in Hand", value: "CASH" },
                    ...bankList.map((b: string) => ({ label: b, value: b })),
                    { label: "Direct to Supplier", value: "DIRECT_TO_SUPPLIER" },
                  ].map((item) => (
                    <SelectItem item={item} key={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </SelectRoot>
            </Field.Root>
          </Box>
        )}

        {accountMode === "BANK" && (
          <Box minW="210px">
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold" color="gray.600" mb={1.5}>
                Select Bank Account
              </Field.Label>
              <SelectRoot
                size="sm"
                collection={createListCollection({
                  items: [
                    { label: "All Bank Accounts", value: "ALL_BANKS" },
                    ...bankList.map((b: string) => ({ label: b, value: b })),
                  ],
                })}
                value={[bankTabAccount]}
                onValueChange={(e) => e.value[0] && setBankTabAccount(e.value[0])}
              >
                <SelectTrigger bg="white">
                  <SelectValueText placeholder="All Bank Accounts" />
                </SelectTrigger>
                <SelectContent>
                  {[
                    { label: "All Bank Accounts", value: "ALL_BANKS" },
                    ...bankList.map((b: string) => ({ label: b, value: b })),
                  ].map((item) => (
                    <SelectItem item={item} key={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </SelectRoot>
            </Field.Root>
          </Box>
        )}

        <Box minW="190px">
          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold" color="gray.600" mb={1.5}>
              Voucher Type
            </Field.Label>
            <SelectRoot
              size="sm"
              collection={voucherTypes}
              value={[typeFilter]}
              onValueChange={(e) => e.value[0] && setTypeFilter(e.value[0])}
            >
              <SelectTrigger bg="white">
                <SelectValueText placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                {voucherTypes.items.map((type) => (
                  <SelectItem item={type} key={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </SelectRoot>
          </Field.Root>
        </Box>

        {accountMode !== "CASH" && (
          <Box minW="170px">
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold" color="gray.600" mb={1.5}>
                Payment Mode
              </Field.Label>
              <SelectRoot
                size="sm"
                collection={paymentModeCollection}
                value={[modeFilter]}
                onValueChange={(e) => e.value[0] && setModeFilter(e.value[0])}
              >
                <SelectTrigger bg="white">
                  <SelectValueText placeholder="All Modes" />
                </SelectTrigger>
                <SelectContent>
                  {paymentModeCollection.items.map((m) => (
                    <SelectItem item={m} key={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </SelectRoot>
            </Field.Root>
          </Box>
        )}

        <Box>
          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold" color="gray.600" mb={1.5}>
              Transaction Side
            </Field.Label>
            <HStack
              bg="gray.50"
              p="1"
              borderRadius="xl"
              border="1px solid"
              borderColor="gray.200"
              width="fit-content"
            >
              {[
                { label: "All", value: "ALL" },
                { label: "Debit (Out)", value: "DEBIT" },
                { label: "Credit (In)", value: "CREDIT" },
              ].map((btn) => (
                <Button
                  key={btn.value}
                  size="xs"
                  variant={sideFilter === btn.value ? "solid" : "ghost"}
                  colorPalette={
                    sideFilter === btn.value
                      ? btn.value === "DEBIT"
                        ? "red"
                        : btn.value === "CREDIT"
                          ? "green"
                          : "brand"
                      : "gray"
                  }
                  onClick={() => setSideFilter(btn.value as any)}
                  borderRadius="lg"
                  px={4}
                  fontWeight="bold"
                >
                  {btn.label}
                </Button>
              ))}
            </HStack>
          </Field.Root>
        </Box>
      </Flex>

      <Box flex="1" my={4}>
        <DateRangeFilter
          startDate={tempDates.start}
          endDate={tempDates.end}
          onStartChange={(val: any) => setTempDates({ ...tempDates, start: val })}
          onEndChange={(val: any) => setTempDates({ ...tempDates, end: val })}
          onSearch={handleSearch}
          onClear={handleClearFilters}
        />
      </Box>
    </>
  );

  return (
    <Box w="full" p={6} bg="bg.canvas" minH="100vh">
      <Flex
        justify="space-between"
        align="center"
        bg="white"
        p={6}
        borderRadius="xl"
        border="1px solid"
        borderColor="brand.100"
        shadow="sm"
        mb={6}
        wrap="wrap"
        gap={4}
      >
        <HStack gap={4}>
          <Box p={2} bg="brand.50" borderRadius="lg" color="brand.600">
            <Icon as={MdOutlineAccountBalanceWallet} boxSize={6} />
          </Box>
          <Box>
            <HStack gap={2} mb={0.5}>
              <Heading
                size="lg"
                letterSpacing="tight"
                color="brand.900"
                lineHeight="short"
              >
                Accounting & Ledgers
              </Heading>
              <Badge
                colorPalette="brand"
                variant="subtle"
                size="sm"
                borderRadius="md"
              >
                Cash · Bank · Cheque · Party
              </Badge>
            </HStack>
            <Text color="brand.500" fontSize="sm" fontWeight="medium">
              Complete cash flow, bank books, cheque lifecycle, direct settlements & party ledgers
            </Text>
          </Box>
        </HStack>

        <Button
          onClick={handleAdd}
          colorPalette="brand"
          size="md"
          px={6}
          fontWeight="bold"
          borderRadius="lg"
          shadow="sm"
          _hover={{ transform: "translateY(-1px)", shadow: "md" }}
        >
          <Icon as={MdAdd} mr={1} boxSize={5} /> New Voucher
        </Button>
      </Flex>

      <Tabs.Root
        value={activeTab}
        onValueChange={(e) => setActiveTab(e.value)}
        variant="enclosed"
        colorPalette="brand"
      >
        <Tabs.List mb={6} bg="white" p={1.5} borderRadius="xl" borderWidth="1px" borderColor="brand.100" overflowX="auto" flexWrap="nowrap">
          <Tabs.Trigger value="position">Present Position</Tabs.Trigger>
          <Tabs.Trigger value="daybook">Day Book (All)</Tabs.Trigger>
          <Tabs.Trigger value="cash">Cash Ledger</Tabs.Trigger>
          <Tabs.Trigger value="bank">Bank Ledger</Tabs.Trigger>
          <Tabs.Trigger value="cheques">Cheque Register</Tabs.Trigger>
          <Tabs.Trigger value="parties">Customer / Supplier Ledgers</Tabs.Trigger>
          <Tabs.Trigger value="direct">Direct Cust -&gt; Supplier</Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="position">
          <AccountPositionTab
            overview={overview}
            loading={isOverviewLoading}
            onSelectAccount={handleSelectAccountFromPosition}
          />
        </Tabs.Content>

        <Tabs.Content value="daybook">
          {renderLedgerFilterBar("DAYBOOK")}
          <AccountingSummaryCard
            vouchers={filteredDayBook}
            allVouchers={vouchers}
            selectedBank={bankFilter}
            openingBalance={
              bankFilter === "ALL"
                ? cashOpeningBalance +
                  Object.values(bankOpeningBalances || {}).reduce(
                    (s: number, val: any) => s + (Number(val) || 0),
                    0,
                  )
                : bankFilter === "CASH"
                  ? cashOpeningBalance
                  : Number(bankOpeningBalances?.[bankFilter]) || 0
            }
          />
          <HStack gap="4" width="full" mb={4}>
            <Box flex="1">
              <SearchBar
                placeholder="Search by particulars, party, reference or type..."
                value={searchQuery}
                onChange={setSearchQuery}
              />
            </Box>
            <Button
              variant="outline"
              color="brand.500"
              onClick={() =>
                handleExport(
                  transformAccountingData(filteredDayBook),
                  exportFormat,
                  "Day Book Report",
                )
              }
            >
              <MdOutlineDownload size="20px" /> Export
            </Button>
          </HStack>
          <VoucherList
            vouchers={filteredDayBook}
            loading={isLoading}
            onEdit={handleEdit}
            onView={handleView}
            onDelete={(v: any) => setVoucherToDelete(v)}
            onApprove={handleApprove}
          />
        </Tabs.Content>

        <Tabs.Content value="cash">
          {renderLedgerFilterBar("CASH")}
          <AccountingSummaryCard
            vouchers={filteredCashEntries}
            allVouchers={vouchers}
            selectedBank="CASH"
            openingBalance={cashOpeningBalance}
          />
          <HStack gap="4" width="full" mb={4}>
            <Box flex="1">
              <SearchBar
                placeholder="Search cash receipts, payments, expenses..."
                value={searchQuery}
                onChange={setSearchQuery}
              />
            </Box>
            <Button
              variant="outline"
              color="brand.500"
              onClick={() =>
                handleExport(
                  transformAccountingData(filteredCashEntries),
                  exportFormat,
                  "Cash Ledger Report",
                )
              }
            >
              <MdOutlineDownload size="20px" /> Export Cash Book
            </Button>
          </HStack>
          <VoucherList
            vouchers={filteredCashEntries}
            loading={isLoading}
            onEdit={handleEdit}
            onView={handleView}
            onDelete={(v: any) => setVoucherToDelete(v)}
            onApprove={handleApprove}
            runningBalanceMap={cashRunningMap}
          />
        </Tabs.Content>

        <Tabs.Content value="bank">
          {renderLedgerFilterBar("BANK")}
          <AccountingSummaryCard
            vouchers={filteredBankEntries}
            allVouchers={vouchers}
            selectedBank={bankTabAccount === "ALL_BANKS" ? "ALL" : bankTabAccount}
            openingBalance={selectedBankOpening}
          />
          <HStack gap="4" width="full" mb={4}>
            <Box flex="1">
              <SearchBar
                placeholder="Search bank transactions, UTR, cheques..."
                value={searchQuery}
                onChange={setSearchQuery}
              />
            </Box>
            <Button
              variant="outline"
              color="brand.500"
              onClick={() =>
                handleExport(
                  transformAccountingData(filteredBankEntries),
                  exportFormat,
                  "Bank Ledger Report",
                )
              }
            >
              <MdOutlineDownload size="20px" /> Export Bank Book
            </Button>
          </HStack>
          <VoucherList
            vouchers={filteredBankEntries}
            loading={isLoading}
            onEdit={handleEdit}
            onView={handleView}
            onDelete={(v: any) => setVoucherToDelete(v)}
            onApprove={handleApprove}
            runningBalanceMap={bankRunningMap}
          />
        </Tabs.Content>

        <Tabs.Content value="cheques">
          <ChequeRegisterTab
            vouchers={vouchers}
            exportFormat={exportFormat}
            onUpdateChequeStatus={handleUpdateChequeStatus}
          />
        </Tabs.Content>

        <Tabs.Content value="parties">
          <PartyLedgerTab exportFormat={exportFormat} />
        </Tabs.Content>

        <Tabs.Content value="direct">
          <DirectSettlementsTab
            settlements={directSettlements}
            exportFormat={exportFormat}
          />
        </Tabs.Content>
      </Tabs.Root>

      <AccountingVoucherModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSubmit}
        initialData={selectedVoucher}
        mode={modalMode}
      />

      <CustomDeleteDialog
        isOpen={!!voucherToDelete}
        onClose={() => setVoucherToDelete(null)}
        onConfirm={handleDeleteConfirm}
        loading={isDeleting}
        title="Delete Voucher?"
        description={`Are you sure you want to delete this voucher for ${voucherToDelete?.particulars}? This cannot be undone.`}
      />
    </Box>
  );
};

export default Accounting;
