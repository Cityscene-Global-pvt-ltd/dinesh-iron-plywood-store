import { useMemo, useState } from "react";
import { Badge, Box, Button, HStack, Stack, Table, Text } from "@chakra-ui/react";
import { MdOutlineDownload } from "react-icons/md";
import SearchBar from "@/components/ui/SearchBar";
import { formatDate } from "@/utils/dateUtils";
import { transformDirectSettlementData } from "@/exportConfigs/accountingExport";
import { handleExport, type ExportFormat } from "@/utils/export";

interface Props {
  settlements: any[];
  exportFormat: ExportFormat;
}

export const DirectSettlementsTab = ({ settlements, exportFormat }: Props) => {
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return (settlements || []).filter(
      (s: any) =>
        !q ||
        s.customerName?.toLowerCase().includes(q) ||
        s.supplierName?.toLowerCase().includes(q) ||
        s.invoiceNumber?.toLowerCase().includes(q) ||
        s.referenceNo?.toLowerCase().includes(q),
    );
  }, [settlements, searchQuery]);

  const totalAmount = useMemo(
    () => filtered.reduce((sum: number, s: any) => sum + (Number(s.amount) || 0), 0),
    [filtered],
  );

  return (
    <Stack gap={5}>
      <Box p={4} bg="teal.50" borderRadius="xl" borderWidth="1px" borderColor="teal.200">
        <HStack justify="space-between" wrap="wrap" gap={3}>
          <Box>
            <Text fontSize="xs" fontWeight="bold" color="teal.700" textTransform="uppercase">
              Direct Customer -&gt; Supplier Settlements
            </Text>
            <Text fontSize="xs" color="teal.600">
              Payments made by customers straight to your suppliers. Credits Customer Receivable and reduces Supplier Payable without affecting Store Cash or Bank balances.
            </Text>
          </Box>
          <Text fontSize="xl" fontWeight="bold" color="teal.800">
            ₹{totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </Text>
        </HStack>
      </Box>

      <HStack gap={4}>
        <Box flex="1">
          <SearchBar
            placeholder="Search customer, supplier, invoice or ref..."
            value={searchQuery}
            onChange={setSearchQuery}
          />
        </Box>
        <Button
          variant="outline"
          colorPalette="brand"
          onClick={() =>
            handleExport(
              transformDirectSettlementData(filtered),
              exportFormat,
              "Direct Settlements",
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
              <Table.ColumnHeader>Date</Table.ColumnHeader>
              <Table.ColumnHeader>Invoice</Table.ColumnHeader>
              <Table.ColumnHeader>Customer (Paid By)</Table.ColumnHeader>
              <Table.ColumnHeader>Supplier (Received By)</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="center">Mode & Ref</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">Amount</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {filtered.length === 0 ? (
              <Table.Row>
                <Table.Cell colSpan={6} textAlign="center" py={8} color="gray.500">
                  No direct customer-to-supplier payments found.
                </Table.Cell>
              </Table.Row>
            ) : (
              filtered.map((row: any) => (
                <Table.Row key={row.id} _hover={{ bg: "brand.50/40" }}>
                  <Table.Cell fontSize="xs">{formatDate(row.voucherDate)}</Table.Cell>
                  <Table.Cell fontFamily="mono" fontSize="xs" fontWeight="bold">
                    {row.invoiceNumber || "-"}
                  </Table.Cell>
                  <Table.Cell fontWeight="medium">{row.customerName || "Customer"}</Table.Cell>
                  <Table.Cell fontWeight="bold" color="teal.700">
                    {row.supplierName || "Supplier"}
                  </Table.Cell>
                  <Table.Cell textAlign="center">
                    <Badge colorPalette="teal" variant="outline" size="xs">
                      {row.paymentMode}
                    </Badge>
                    {row.referenceNo && (
                      <Text fontSize="xs" color="gray.500" fontFamily="mono">
                        {row.referenceNo}
                      </Text>
                    )}
                  </Table.Cell>
                  <Table.Cell textAlign="end" fontWeight="bold" color="teal.700">
                    ₹{Number(row.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table.Root>
      </Box>
    </Stack>
  );
};
