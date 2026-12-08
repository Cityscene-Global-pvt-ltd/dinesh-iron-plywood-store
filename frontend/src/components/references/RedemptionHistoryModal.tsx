import {
  Box,
  Stack,
  Text,
  Table,
  HStack,
  Badge,
  IconButton,
  Grid,
} from "@chakra-ui/react";
import { CustomModal } from "@/components/ui/CustomModal";
import { CustomTable } from "@/components/ui/CustomTable";
import { Button } from "@/components/ui/button";
import { PointLedgerEntry, RedemptionHistoryModalProps } from "@/types/references";
import {
  useGetReferencePointsLedgerQuery,
  useCancelRedemptionMutation,
  useDeletePointAdjustmentMutation,
} from "@/store/apiSlice";
import { formatDate } from "@/utils/dateUtils";
import { CustomSpinner } from "@/components/ui/CustomSpinner";
import { MdDelete, MdExposure, MdOutlineDownload } from "react-icons/md";
import { toast } from "@/utils/toast";
import { useAuth } from "@/hooks/useAuth";
import { useState } from "react";
import { CustomDeleteDialog } from "@/components/ui/CustomDeleteDialog";
import { handleExport } from "@/utils/export";

const ENTRY_TYPE_META: Record<
  PointLedgerEntry["entryType"],
  { label: string; color: string; sign: "+" | "-" }
> = {
  OPENING: { label: "Opening", color: "blue", sign: "+" },
  EARNED: { label: "Sale Earned", color: "teal", sign: "+" },
  MANUAL_ADD: { label: "Admin Added", color: "purple", sign: "+" },
  MANUAL_SUBTRACT: { label: "Admin Minus", color: "red", sign: "-" },
  REDEEM: { label: "Redeemed", color: "orange", sign: "-" },
};

export const RedemptionHistoryModal = ({
  isOpen,
  onClose,
  reference,
  onAdjustPoints,
  disableClose = false,
}: RedemptionHistoryModalProps) => {
  const { isSuperAdmin, isAdmin } = useAuth();
  const canAdjustPoints = isSuperAdmin || isAdmin;
  const {
    data: ledgerEntries = [],
    isLoading,
  } = useGetReferencePointsLedgerQuery(reference?.id || "", {
    skip: !reference?.id || !isOpen,
  });

  const [cancelRedemption, { isLoading: isCancelling }] =
    useCancelRedemptionMutation();
  const [deletePointAdjustment, { isLoading: isRevertingAdjustment }] =
    useDeletePointAdjustmentMutation();
  const [targetToDelete, setTargetToDelete] = useState<PointLedgerEntry | null>(
    null,
  );

  if (!reference) return null;

  const openingPoints = Number(reference.openingPoints || 0);
  const totalPoints = Number(reference.points || 0);
  const alreadyRedeemed = Number(reference.redeemedPoints || 0);
  const availablePoints = Math.max(0, totalPoints - alreadyRedeemed);

  const handleConfirmRevert = async () => {
    if (!targetToDelete) return;
    try {
      if (targetToDelete.recordSource === "REDEMPTION") {
        await cancelRedemption(targetToDelete.id).unwrap();
        toast.success(
          `Redemption of ${targetToDelete.points} points reverted successfully!`,
        );
      } else {
        await deletePointAdjustment(targetToDelete.id).unwrap();
        toast.success(
          `Point adjustment (${targetToDelete.points} pts) reverted successfully!`,
        );
      }
      setTargetToDelete(null);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Failed to revert entry");
    }
  };

  const handleExportLedger = () => {
    const rows = ledgerEntries.map((item: PointLedgerEntry) => {
      const meta = ENTRY_TYPE_META[item.entryType] || {
        label: item.entryType,
        color: "gray",
        sign: "+",
      };
      return {
        Date: formatDate(item.transactionDate),
        Type: meta.label,
        Points: `${meta.sign}${item.points}`,
        "Amount (₹)": item.entryType === "REDEEM" ? Number(item.amount || 0) : 0,
        Mode: item.paymentMode ? `${item.paymentMode}${item.bankName ? ` (${item.bankName})` : ""}` : "-",
        "Ref / Txn No": item.referenceNo || "-",
        Notes: item.notes || "-",
        By: item.createdBy || "-",
      };
    });
    handleExport(rows, "xlsx", `${reference.name}_Points_Ledger`);
  };

  const columns = [
    { label: "Date", align: "start" as const },
    { label: "Type", align: "center" as const },
    { label: "Points", align: "end" as const },
    { label: "Payout / Mode", align: "start" as const },
    { label: "Notes / Ref", align: "start" as const },
    { label: "By", align: "start" as const },
    { label: "Action", align: "center" as const },
  ];

  return (
    <>
      <CustomModal
        title="Reference Points Ledger"
        open={isOpen}
        onOpenChange={({ open }) => !open && !disableClose && onClose()}
        closeOnInteractOutside={!disableClose}
        width="3xl"
        confirmLabel="Close"
        onConfirm={onClose}
      >
        <Stack gap={5}>
          {/* Header Info Banner */}
          <Box
            p={4}
            bg="bg.muted"
            borderRadius="xl"
            borderWidth="1px"
            borderColor="brand.200"
          >
            <HStack justify="space-between" align="start">
              <Box>
                <Text fontSize="xs" fontWeight="bold" color="brand.600" textTransform="uppercase">
                  {reference.referenceNumber || "N/A"}
                </Text>
                <Text fontSize="lg" fontWeight="bold" color="brand.900">
                  {reference.name}
                </Text>
                <Text fontSize="xs" color="gray.600">
                  Mobile: {reference.mobile}
                </Text>
              </Box>
              <Badge
                colorPalette="green"
                variant="subtle"
                size="md"
                borderRadius="md"
              >
                {availablePoints} Available
              </Badge>
            </HStack>

            <Grid templateColumns="repeat(4, 1fr)" gap={2} mt={3} pt={3} borderTopWidth="1px" borderColor="brand.100">
              <Box textAlign="center">
                <Text fontSize="2xs" color="gray.500" textTransform="uppercase" fontWeight="bold">
                  Opening Balance
                </Text>
                <Text fontSize="sm" fontWeight="bold" color="gray.700">
                  {openingPoints}
                </Text>
              </Box>
              <Box textAlign="center">
                <Text fontSize="2xs" color="gray.500" textTransform="uppercase" fontWeight="bold">
                  Total Points
                </Text>
                <Text fontSize="sm" fontWeight="bold" color="blue.600">
                  {totalPoints}
                </Text>
              </Box>
              <Box textAlign="center">
                <Text fontSize="2xs" color="gray.500" textTransform="uppercase" fontWeight="bold">
                  Redeemed
                </Text>
                <Text fontSize="sm" fontWeight="bold" color="orange.600">
                  {alreadyRedeemed}
                </Text>
              </Box>
              <Box textAlign="center">
                <Text fontSize="2xs" color="gray.500" textTransform="uppercase" fontWeight="bold">
                  Ledger Entries
                </Text>
                <Text fontSize="sm" fontWeight="bold" color="purple.600">
                  {ledgerEntries.length}
                </Text>
              </Box>
            </Grid>
          </Box>

          <HStack justify="space-between" align="center">
            <Text fontSize="xs" fontWeight="bold" color="gray.600" textTransform="uppercase">
              Points Ledger Entries
            </Text>
            <HStack gap={2}>
              {ledgerEntries.length > 0 && (
                <Button size="xs" variant="outline" onClick={handleExportLedger}>
                  <MdOutlineDownload /> Export Ledger
                </Button>
              )}
              {canAdjustPoints && onAdjustPoints && (
                <Button
                  size="xs"
                  colorPalette="purple"
                  variant="solid"
                  onClick={onAdjustPoints}
                >
                  <MdExposure /> Add / Minus Points
                </Button>
              )}
            </HStack>
          </HStack>

          {/* Ledger Table */}
          {isLoading ? (
            <CustomSpinner message="Loading points ledger..." />
          ) : ledgerEntries.length === 0 ? (
            <Box
              p={6}
              textAlign="center"
              borderRadius="lg"
              borderWidth="1px"
              borderColor="gray.200"
              bg="gray.50"
            >
              <Text color="gray.500" fontSize="sm">
                No points ledger entries recorded for this reference yet.
              </Text>
            </Box>
          ) : (
            <CustomTable
              columns={columns}
              data={ledgerEntries}
              maxRows={8}
              renderRow={(item: PointLedgerEntry) => {
                const meta = ENTRY_TYPE_META[item.entryType] || {
                  label: item.entryType,
                  color: "gray",
                  sign: "+",
                };
                const isManualAdjustment =
                  item.entryType === "MANUAL_ADD" ||
                  item.entryType === "MANUAL_SUBTRACT";
                const canRevert =
                  canAdjustPoints &&
                  (item.recordSource === "REDEMPTION" || isManualAdjustment);

                return (
                  <Table.Row key={`${item.recordSource}-${item.id}`} _hover={{ bg: "brand.50/50" }}>
                    <Table.Cell py={3} fontSize="xs" fontWeight="medium">
                      {formatDate(item.transactionDate)}
                    </Table.Cell>
                    <Table.Cell py={3} textAlign="center">
                      <Badge size="xs" variant="subtle" colorPalette={meta.color}>
                        {meta.label}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell
                      py={3}
                      textAlign="end"
                      fontWeight="bold"
                      color={meta.sign === "+" ? "green.700" : item.entryType === "REDEEM" ? "orange.700" : "red.700"}
                    >
                      {meta.sign}
                      {item.points} pts
                    </Table.Cell>
                    <Table.Cell py={3} fontSize="xs">
                      {item.entryType === "REDEEM" ? (
                        <Stack gap={0}>
                          <Text fontWeight="bold" color="green.700">
                            ₹{Number(item.amount || 0).toFixed(2)}
                          </Text>
                          <Text fontSize="2xs" color="gray.500">
                            {item.paymentMode || "CASH"}
                            {item.bankName ? ` (${item.bankName})` : ""}
                          </Text>
                        </Stack>
                      ) : (
                        <Text color="gray.400">-</Text>
                      )}
                    </Table.Cell>
                    <Table.Cell py={3} fontSize="xs" maxW="200px">
                      <Text truncate color="gray.700" title={item.notes || ""}>
                        {item.notes || "-"}
                      </Text>
                      {item.referenceNo && (
                        <Text fontSize="2xs" color="gray.500" truncate>
                          Ref: {item.referenceNo}
                        </Text>
                      )}
                    </Table.Cell>
                    <Table.Cell py={3} fontSize="xs" color="gray.500">
                      {item.createdBy || "-"}
                    </Table.Cell>
                    <Table.Cell py={3} textAlign="center">
                      {canRevert && (
                        <IconButton
                          size="xs"
                          variant="ghost"
                          colorPalette="red"
                          onClick={() => setTargetToDelete(item)}
                          aria-label="Revert ledger entry"
                          title={
                            item.recordSource === "REDEMPTION"
                              ? "Revert redemption (restores points)"
                              : "Revert point adjustment"
                          }
                        >
                          <MdDelete />
                        </IconButton>
                      )}
                    </Table.Cell>
                  </Table.Row>
                );
              }}
            />
          )}
        </Stack>
      </CustomModal>

      <CustomDeleteDialog
        isOpen={!!targetToDelete}
        onClose={() => setTargetToDelete(null)}
        onConfirm={handleConfirmRevert}
        loading={isCancelling || isRevertingAdjustment}
        title={
          targetToDelete?.recordSource === "REDEMPTION"
            ? "Revert Points Redemption?"
            : "Revert Point Adjustment?"
        }
        description={
          targetToDelete?.recordSource === "REDEMPTION"
            ? `Are you sure you want to revert this redemption of ${targetToDelete?.points} points (₹${targetToDelete?.amount})? The points will be restored to ${reference.name}'s balance.`
            : `Are you sure you want to revert this ${targetToDelete?.entryType === "MANUAL_ADD" ? "added" : "subtracted"} adjustment of ${targetToDelete?.points} points for ${reference.name}?`
        }
      />
    </>
  );
};

