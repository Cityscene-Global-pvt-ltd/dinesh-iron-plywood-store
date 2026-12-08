import { useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Field,
  Flex,
  HStack,
  Input,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { MdCheckCircle, MdCancel, MdOutlineDownload } from "react-icons/md";
import SearchBar from "@/components/ui/SearchBar";
import { CustomModal } from "@/components/ui/CustomModal";
import { formatDate, getISTDateString } from "@/utils/dateUtils";
import { transformChequeRegisterData } from "@/exportConfigs/accountingExport";
import { handleExport, type ExportFormat } from "@/utils/export";
import { useAuth } from "@/hooks/useAuth";

interface Props {
  vouchers: any[];
  exportFormat: ExportFormat;
  onUpdateChequeStatus: (payload: {
    id: string;
    chequeStatus: "PENDING" | "CLEARED" | "BOUNCED";
    clearingDate?: string;
    chequeRemarks?: string;
  }) => Promise<void>;
}

export const ChequeRegisterTab = ({
  vouchers,
  exportFormat,
  onUpdateChequeStatus,
}: Props) => {
  const { isAdmin, isSuperAdmin } = useAuth();
  const canManageCheque = isAdmin || isSuperAdmin;

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [directionFilter, setDirectionFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCheque, setActiveCheque] = useState<any>(null);
  const [nextStatus, setNextStatus] = useState<"CLEARED" | "BOUNCED">("CLEARED");
  const [clearingDate, setClearingDate] = useState(getISTDateString(new Date()));
  const [remarks, setRemarks] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const chequeVouchers = useMemo(() => {
    return (vouchers || []).filter((v: any) => v.paymentMode === "CHEQUE");
  }, [vouchers]);

  const filteredCheques = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return chequeVouchers.filter((c: any) => {
      const cStatus = c.chequeStatus || "PENDING";
      const matchesStatus = statusFilter === "ALL" || cStatus === statusFilter;
      const matchesDirection =
        directionFilter === "ALL" || c.transactionSide === directionFilter;
      const matchesSearch =
        !q ||
        c.referenceNo?.toLowerCase().includes(q) ||
        c.particulars?.toLowerCase().includes(q) ||
        c.bankName?.toLowerCase().includes(q) ||
        c.chequePartyBank?.toLowerCase().includes(q) ||
        c.customerName?.toLowerCase().includes(q) ||
        c.supplierName?.toLowerCase().includes(q);
      return matchesStatus && matchesDirection && matchesSearch;
    });
  }, [chequeVouchers, statusFilter, directionFilter, searchQuery]);

  const summary = useMemo(() => {
    return chequeVouchers.reduce(
      (acc, c) => {
        const amt = Number(c.amount) || 0;
        const st = c.chequeStatus || "PENDING";
        if (st === "PENDING") {
          if (c.transactionSide === "CREDIT") acc.pendingIn += amt;
          else acc.pendingOut += amt;
        } else if (st === "CLEARED") {
          acc.cleared += amt;
        } else if (st === "BOUNCED") {
          acc.bounced += amt;
        }
        return acc;
      },
      { pendingIn: 0, pendingOut: 0, cleared: 0, bounced: 0 },
    );
  }, [chequeVouchers]);

  const openActionModal = (cheque: any, action: "CLEARED" | "BOUNCED") => {
    setActiveCheque(cheque);
    setNextStatus(action);
    setClearingDate(getISTDateString(new Date()));
    setRemarks(cheque.chequeRemarks || "");
  };

  const handleConfirmAction = async () => {
    if (!activeCheque) return;
    setIsSubmitting(true);
    try {
      await onUpdateChequeStatus({
        id: activeCheque.id,
        chequeStatus: nextStatus,
        clearingDate: nextStatus === "CLEARED" ? clearingDate : undefined,
        chequeRemarks: remarks.trim() || undefined,
      });
      setActiveCheque(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Stack gap={5}>
      <Flex gap={4} wrap="wrap">
        <Box p={4} bg="white" borderRadius="xl" borderWidth="1px" borderColor="orange.200" flex="1" minW="180px">
          <Text fontSize="xs" color="gray.500" fontWeight="bold">Pending Received (In)</Text>
          <Text fontSize="lg" fontWeight="bold" color="orange.600">
            ₹{summary.pendingIn.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </Text>
        </Box>
        <Box p={4} bg="white" borderRadius="xl" borderWidth="1px" borderColor="purple.200" flex="1" minW="180px">
          <Text fontSize="xs" color="gray.500" fontWeight="bold">Pending Issued (Out)</Text>
          <Text fontSize="lg" fontWeight="bold" color="purple.600">
            ₹{summary.pendingOut.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </Text>
        </Box>
        <Box p={4} bg="white" borderRadius="xl" borderWidth="1px" borderColor="green.200" flex="1" minW="180px">
          <Text fontSize="xs" color="gray.500" fontWeight="bold">Total Cleared Cheques</Text>
          <Text fontSize="lg" fontWeight="bold" color="green.600">
            ₹{summary.cleared.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </Text>
        </Box>
        <Box p={4} bg="white" borderRadius="xl" borderWidth="1px" borderColor="red.200" flex="1" minW="180px">
          <Text fontSize="xs" color="gray.500" fontWeight="bold">Bounced Cheques</Text>
          <Text fontSize="lg" fontWeight="bold" color="red.600">
            ₹{summary.bounced.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </Text>
        </Box>
      </Flex>

      <Flex justify="space-between" wrap="wrap" gap={4} align="center">
        <HStack gap={2} wrap="wrap">
          {["ALL", "PENDING", "CLEARED", "BOUNCED"].map((st) => (
            <Button
              key={st}
              size="xs"
              variant={statusFilter === st ? "solid" : "outline"}
              colorPalette={
                st === "CLEARED"
                  ? "green"
                  : st === "BOUNCED"
                    ? "red"
                    : st === "PENDING"
                      ? "orange"
                      : "brand"
              }
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </Button>
          ))}
        </HStack>

        <HStack gap={2} wrap="wrap">
          {[
            { label: "All Directions", value: "ALL" },
            { label: "Received (In)", value: "CREDIT" },
            { label: "Issued (Out)", value: "DEBIT" },
          ].map((dir) => (
            <Button
              key={dir.value}
              size="xs"
              variant={directionFilter === dir.value ? "solid" : "ghost"}
              onClick={() => setDirectionFilter(dir.value)}
            >
              {dir.label}
            </Button>
          ))}
        </HStack>
      </Flex>

      <HStack gap={4}>
        <Box flex="1">
          <SearchBar
            placeholder="Search cheque no, party, bank..."
            value={searchQuery}
            onChange={setSearchQuery}
          />
        </Box>
        <Button
          variant="outline"
          colorPalette="brand"
          onClick={() =>
            handleExport(
              transformChequeRegisterData(filteredCheques),
              exportFormat,
              "Cheque Register",
            )
          }
        >
          <MdOutlineDownload /> Export
        </Button>
      </HStack>

      <Box bg="white" p={5} borderRadius="xl" borderWidth="1px" borderColor="brand.200" overflowX="auto">
        <Table.Root size="sm">
          <Table.Header>
            <Table.Row bg="gray.50">
              <Table.ColumnHeader>Cheque Date</Table.ColumnHeader>
              <Table.ColumnHeader>Cheque No</Table.ColumnHeader>
              <Table.ColumnHeader>Direction</Table.ColumnHeader>
              <Table.ColumnHeader>Our Bank</Table.ColumnHeader>
              <Table.ColumnHeader>Party & Particulars</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">Amount</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="center">Status</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="center">Actions</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {filteredCheques.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan={8} textAlign="center" py={8} color="gray.500">
                  No cheques found matching your filters.
                </Table.Cell>
              </Table.Row>
            ) : (
              filteredCheques.map((c: any) => {
                const cStatus = c.chequeStatus || "PENDING";
                return (
                  <Table.Row key={c.id} _hover={{ bg: "brand.50/40" }}>
                    <Table.Cell>
                      <Text fontSize="sm">{formatDate(c.chequeDate || c.voucherDate)}</Text>
                      {c.clearingDate && (
                        <Text fontSize="xs" color="green.600">
                          Cleared: {formatDate(c.clearingDate)}
                        </Text>
                      )}
                    </Table.Cell>
                    <Table.Cell fontFamily="mono" fontSize="xs" fontWeight="bold">
                      {c.referenceNo || "-"}
                    </Table.Cell>
                    <Table.Cell>
                      <Badge colorPalette={c.transactionSide === "CREDIT" ? "green" : "red"} size="xs">
                        {c.transactionSide === "CREDIT" ? "Received" : "Issued"}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell fontSize="xs">
                      <Text fontWeight="medium">{c.bankName}</Text>
                      {c.chequePartyBank && (
                        <Text color="gray.500">Party Bank: {c.chequePartyBank}</Text>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      <Text fontSize="sm" fontWeight="bold">{c.particulars}</Text>
                      {(c.customerName || c.supplierName) && (
                        <Text fontSize="xs" color="brand.600">
                          Party: {c.customerName || c.supplierName}
                        </Text>
                      )}
                      {c.chequeRemarks && (
                        <Text fontSize="xs" color="gray.500">
                          Note: {c.chequeRemarks}
                        </Text>
                      )}
                    </Table.Cell>
                    <Table.Cell textAlign="end" fontWeight="bold">
                      ₹{Number(c.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </Table.Cell>
                    <Table.Cell textAlign="center">
                      <Badge
                        colorPalette={
                          cStatus === "CLEARED"
                            ? "green"
                            : cStatus === "BOUNCED"
                              ? "red"
                              : "orange"
                        }
                      >
                        {cStatus}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell textAlign="center">
                      {canManageCheque && cStatus !== "CLEARED" && (
                        <HStack gap={1} justify="center">
                          <Button
                            size="xs"
                            colorPalette="green"
                            variant="subtle"
                            onClick={() => openActionModal(c, "CLEARED")}
                          >
                            <MdCheckCircle /> Clear
                          </Button>
                          {cStatus !== "BOUNCED" && (
                            <Button
                              size="xs"
                              colorPalette="red"
                              variant="subtle"
                              onClick={() => openActionModal(c, "BOUNCED")}
                            >
                              <MdCancel /> Bounce
                            </Button>
                          )}
                        </HStack>
                      )}
                      {canManageCheque && cStatus === "CLEARED" && (
                        <Button
                          size="xs"
                          colorPalette="red"
                          variant="ghost"
                          onClick={() => openActionModal(c, "BOUNCED")}
                        >
                          Mark Bounced
                        </Button>
                      )}
                    </Table.Cell>
                  </Table.Row>
                );
              })
            )}
          </Table.Body>
        </Table.Root>
      </Box>

      <CustomModal
        open={Boolean(activeCheque)}
        onOpenChange={() => setActiveCheque(null)}
        title={
          nextStatus === "CLEARED" ? "Mark Cheque as Cleared" : "Mark Cheque as Bounced"
        }
        onConfirm={handleConfirmAction}
        confirmLabel={isSubmitting ? "Saving..." : "Confirm"}
        width="md"
      >
        <Stack gap={4}>
          <Text fontSize="sm">
            Cheque <b>{activeCheque?.referenceNo}</b> for{" "}
            <b>₹{Number(activeCheque?.amount || 0).toLocaleString("en-IN")}</b> (
            {activeCheque?.particulars})
          </Text>
          {nextStatus === "BOUNCED" && (
            <Box p={3} bg="red.50" borderRadius="md" borderWidth="1px" borderColor="red.200">
              <Text fontSize="xs" color="red.700" fontWeight="medium">
                Marking this cheque as bounced will remove it from cleared bank flow and reopen the linked Customer/Supplier invoice or bill balance.
              </Text>
            </Box>
          )}
          {nextStatus === "CLEARED" && (
            <Field.Root>
              <Field.Label fontSize="xs" fontWeight="bold">
                Clearing Date
              </Field.Label>
              <Input
                type="date"
                size="sm"
                value={clearingDate}
                onChange={(e) => setClearingDate(e.target.value)}
              />
            </Field.Root>
          )}
          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold">
              Remarks
            </Field.Label>
            <Input
              size="sm"
              placeholder={
                nextStatus === "BOUNCED"
                  ? "Reason for bounce (e.g., Insufficient funds)"
                  : "Optional clearing note"
              }
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
            />
          </Field.Root>
        </Stack>
      </CustomModal>
    </Stack>
  );
};
