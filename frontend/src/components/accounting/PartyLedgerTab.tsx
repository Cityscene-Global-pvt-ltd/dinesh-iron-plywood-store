import { useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Field,
  Flex,
  HStack,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { SearchableSelect, type SearchableOption } from "@/components/ui/SearchableSelect";
import { MdOutlineDownload } from "react-icons/md";
import {
  useGetCustomersQuery,
  useGetSuppliersQuery,
  useGetPartyLedgerQuery,
} from "@/store/apiSlice";
import { CustomSpinner } from "@/components/ui/CustomSpinner";
import { formatDate } from "@/utils/dateUtils";
import { transformPartyLedgerData } from "@/exportConfigs/accountingExport";
import { handleExport, type ExportFormat } from "@/utils/export";

interface Props {
  exportFormat: ExportFormat;
}

const fmt = (val: number) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const PartyLedgerTab = ({ exportFormat }: Props) => {
  const [entityType, setEntityType] = useState<"CUSTOMER" | "SUPPLIER">("CUSTOMER");
  const [selectedId, setSelectedId] = useState<string>("");
  const [partySearch, setPartySearch] = useState("");

  const { data: customers = [] } = useGetCustomersQuery();
  const { data: suppliers = [] } = useGetSuppliersQuery();

  const entityList = entityType === "CUSTOMER" ? customers : suppliers;

  const partyItems = useMemo<SearchableOption[]>(() => {
    const q = partySearch.toLowerCase();
    const filtered = (entityList || []).filter((p: any) =>
      `${p.name || ""} ${p.mobile || ""}`.toLowerCase().includes(q),
    );
    return filtered.map((p: any) => ({
      label: p.mobile ? `${p.name} (${p.mobile})` : p.name || "",
      value: p.id || "",
    }));
  }, [entityList, partySearch]);

  const {
    currentData: ledgerData,
    isFetching,
    isError,
  } = useGetPartyLedgerQuery(
    { entityType, entityId: selectedId },
    { skip: !selectedId },
  );

  const entries = ledgerData?.entries || [];
  const openingBalance = Number(ledgerData?.openingBalance || 0);

  return (
    <Stack gap={5}>
      <Flex
        gap={4}
        wrap="wrap"
        bg="white"
        p={5}
        borderRadius="xl"
        borderWidth="1px"
        borderColor="brand.200"
        align="end"
      >
        <Box>
          <Text fontSize="xs" fontWeight="bold" color="gray.600" mb={1.5}>
            Party Type
          </Text>
          <HStack bg="gray.50" p={1} borderRadius="lg" borderWidth="1px" borderColor="gray.200">
            {(["CUSTOMER", "SUPPLIER"] as const).map((t) => (
              <Button
                key={t}
                size="sm"
                variant={entityType === t ? "solid" : "ghost"}
                colorPalette="brand"
                onClick={() => {
                  setEntityType(t);
                  setSelectedId("");
                  setPartySearch("");
                }}
              >
                {t === "CUSTOMER" ? "Customer Ledger" : "Supplier Ledger"}
              </Button>
            ))}
          </HStack>
        </Box>

        <Box minW="300px" flex="1">
          <Field.Root>
            <Field.Label fontSize="xs" fontWeight="bold" color="gray.600">
              Select {entityType === "CUSTOMER" ? "Customer" : "Supplier"}
            </Field.Label>
            <SearchableSelect
              size="sm"
              items={partyItems}
              value={selectedId ? [selectedId] : []}
              onSelect={(val) => setSelectedId(val)}
              searchValue={partySearch}
              onSearchChange={setPartySearch}
              triggerBg="white"
              placeholder={`Choose ${entityType === "CUSTOMER" ? "customer" : "supplier"}...`}
              searchPlaceholder="Search name or mobile..."
              portalled={false}
              maxH="260px"
            />
          </Field.Root>
        </Box>

        {selectedId && ledgerData && (
          <Button
            variant="outline"
            colorPalette="brand"
            size="sm"
            onClick={() =>
              handleExport(
                transformPartyLedgerData(entries, openingBalance),
                exportFormat,
                `${ledgerData.entity?.name || entityType}_Ledger`,
              )
            }
          >
            <MdOutlineDownload /> Export Statement
          </Button>
        )}
      </Flex>

      {!selectedId ? (
        <Box
          p={10}
          bg="white"
          borderRadius="xl"
          borderWidth="1px"
          borderColor="brand.200"
          textAlign="center"
        >
          <Text color="gray.500" fontSize="sm">
            Select a {entityType === "CUSTOMER" ? "Customer" : "Supplier"} above to view their full account ledger, payments, direct settlements, and running balance.
          </Text>
        </Box>
      ) : isFetching ? (
        <CustomSpinner message="Loading party ledger..." />
      ) : isError ? (
        <Box
          p={8}
          bg="red.50"
          borderRadius="xl"
          borderWidth="1px"
          borderColor="red.200"
          textAlign="center"
        >
          <Text color="red.600" fontSize="sm" fontWeight="medium">
            Failed to load party ledger. Please refresh and try again.
          </Text>
        </Box>
      ) : ledgerData ? (
        <>
          <Flex gap={4} wrap="wrap">
            <Box p={4} bg="white" borderRadius="xl" borderWidth="1px" borderColor="brand.200" flex="1" minW="160px">
              <Text fontSize="xs" color="gray.500" fontWeight="bold">Opening Balance</Text>
              <Text fontSize="lg" fontWeight="bold">{fmt(openingBalance)}</Text>
            </Box>
            <Box p={4} bg="white" borderRadius="xl" borderWidth="1px" borderColor="brand.200" flex="1" minW="160px">
              <Text fontSize="xs" color="gray.500" fontWeight="bold">
                {entityType === "CUSTOMER" ? "Total Billed (Dr)" : "Total Paid / Direct (Dr)"}
              </Text>
              <Text fontSize="lg" fontWeight="bold" color={entityType === "CUSTOMER" ? "brand.900" : "green.600"}>
                {fmt(ledgerData.totalDebit)}
              </Text>
            </Box>
            <Box p={4} bg="white" borderRadius="xl" borderWidth="1px" borderColor="brand.200" flex="1" minW="160px">
              <Text fontSize="xs" color="gray.500" fontWeight="bold">
                {entityType === "CUSTOMER" ? "Total Received / Returned (Cr)" : "Total Purchase Bills (Cr)"}
              </Text>
              <Text fontSize="lg" fontWeight="bold" color={entityType === "CUSTOMER" ? "green.600" : "brand.900"}>
                {fmt(ledgerData.totalCredit)}
              </Text>
            </Box>
            <Box p={4} bg="white" borderRadius="xl" borderWidth="1px" borderColor="red.200" flex="1" minW="160px">
              <Text fontSize="xs" color="gray.500" fontWeight="bold">
                {entityType === "CUSTOMER" ? "Net Receivable" : "Net Payable"}
              </Text>
              <Text fontSize="lg" fontWeight="bold" color={ledgerData.closingBalance > 0 ? "red.600" : "green.600"}>
                {fmt(ledgerData.closingBalance)}
              </Text>
            </Box>
          </Flex>

          <Box bg="white" p={5} borderRadius="xl" borderWidth="1px" borderColor="brand.200" overflowX="auto">
            <Table.Root size="sm">
              <Table.Header>
                <Table.Row bg="gray.50">
                  <Table.ColumnHeader>Date</Table.ColumnHeader>
                  <Table.ColumnHeader>Type</Table.ColumnHeader>
                  <Table.ColumnHeader>Particulars & Ref</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="center">Mode</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">Debit (Dr)</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">Credit (Cr)</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">Balance</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {openingBalance !== 0 && (
                  <Table.Row bg="gray.50/70">
                    <Table.Cell>-</Table.Cell>
                    <Table.Cell><Badge colorPalette="gray" size="xs">OPENING</Badge></Table.Cell>
                    <Table.Cell fontWeight="bold">Opening Balance</Table.Cell>
                    <Table.Cell textAlign="center">-</Table.Cell>
                    <Table.Cell textAlign="end">-</Table.Cell>
                    <Table.Cell textAlign="end">-</Table.Cell>
                    <Table.Cell textAlign="end" fontWeight="bold">{fmt(openingBalance)}</Table.Cell>
                  </Table.Row>
                )}
                {entries.length === 0 ? (
                  <Table.Row>
                    <Table.Cell colSpan={7} textAlign="center" py={8} color="gray.500">
                      No transactions recorded for this party.
                    </Table.Cell>
                  </Table.Row>
                ) : (
                  entries.map((e: any) => (
                    <Table.Row key={e.id} _hover={{ bg: "brand.50/40" }} opacity={e.isBounced ? 0.65 : 1}>
                      <Table.Cell fontSize="xs">{formatDate(e.date)}</Table.Cell>
                      <Table.Cell>
                        <Badge
                          size="xs"
                          colorPalette={
                            e.isBounced
                              ? "red"
                              : e.entryType === "DIRECT_TO_SUPPLIER" || e.entryType === "DIRECT_SALE"
                                ? "teal"
                                : e.debit > 0
                                  ? "blue"
                                  : "green"
                          }
                        >
                          {String(e.entryType || "").replace(/_/g, " ")}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        <Text fontSize="sm" fontWeight="medium">{e.particulars}</Text>
                        {e.ref && (
                          <Text fontSize="xs" color="gray.500" fontFamily="mono">
                            Ref: {e.ref} {e.isBounced ? "(BOUNCED)" : ""}
                          </Text>
                        )}
                      </Table.Cell>
                      <Table.Cell textAlign="center" fontSize="xs">
                        {e.mode || "-"}
                      </Table.Cell>
                      <Table.Cell textAlign="end" fontWeight="medium">
                        {e.debit > 0 ? fmt(e.debit) : "-"}
                      </Table.Cell>
                      <Table.Cell textAlign="end" fontWeight="medium">
                        {e.credit > 0 ? fmt(e.credit) : "-"}
                      </Table.Cell>
                      <Table.Cell textAlign="end" fontWeight="bold" color={e.balance > 0 ? "red.600" : "green.600"}>
                        {fmt(e.balance)}
                      </Table.Cell>
                    </Table.Row>
                  ))
                )}
              </Table.Body>
            </Table.Root>
          </Box>
        </>
      ) : null}
    </Stack>
  );
};
