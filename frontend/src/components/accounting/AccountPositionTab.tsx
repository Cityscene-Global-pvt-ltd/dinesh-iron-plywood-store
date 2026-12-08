import {
  Box,
  Grid,
  GridItem,
  Heading,
  HStack,
  Stack,
  Table,
  Text,
  Badge,
  Button,
} from "@chakra-ui/react";
import {
  MdAccountBalance,
  MdAccountBalanceWallet,
  MdPendingActions,
  MdSwapHoriz,
  MdTrendingUp,
  MdTrendingDown,
  MdSettings,
} from "react-icons/md";
import { useNavigate } from "react-router-dom";
import { CustomSpinner } from "@/components/ui/CustomSpinner";

interface Props {
  overview: any;
  loading: boolean;
  onSelectAccount?: (accountName: string) => void;
}

const formatCurrency = (val: number) =>
  `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const AccountPositionTab = ({
  overview,
  loading,
  onSelectAccount,
}: Props) => {
  const navigate = useNavigate();

  if (loading || !overview) {
    return <CustomSpinner message="Calculating present financial position..." />;
  }

  const cash = overview.cashInHand || {};
  const bankAccounts = overview.bankAccounts || [];
  const pendingCheques = overview.pendingCheques || {};

  const kpiCards = [
    {
      label: "Cash in Hand",
      value: cash.currentBalance || 0,
      sub: `Opening: ${formatCurrency(cash.openingBalance || 0)}`,
      icon: MdAccountBalanceWallet,
      color: "green.600",
      bg: "green.50",
    },
    {
      label: "Total Bank Balance (Cleared)",
      value: overview.totalBankBalance || 0,
      sub: `${bankAccounts.length} bank account${bankAccounts.length === 1 ? "" : "s"}`,
      icon: MdAccountBalance,
      color: "blue.600",
      bg: "blue.50",
    },
    {
      label: "Uncleared Cheques (In / Out)",
      value: (pendingCheques.inAmount || 0) - (pendingCheques.outAmount || 0),
      sub: `In: ${formatCurrency(pendingCheques.inAmount || 0)} (${pendingCheques.inCount || 0}) | Out: ${formatCurrency(pendingCheques.outAmount || 0)} (${pendingCheques.outCount || 0})`,
      icon: MdPendingActions,
      color: "orange.600",
      bg: "orange.50",
    },
    {
      label: "Customer Receivables",
      value: overview.totalReceivables || 0,
      sub: "Includes opening + invoice dues",
      icon: MdTrendingUp,
      color: "teal.600",
      bg: "teal.50",
    },
    {
      label: "Supplier Payables",
      value: overview.totalPayables || 0,
      sub: `Direct Cust->Sup: ${formatCurrency(overview.directSettlementsTotal || 0)}`,
      icon: MdTrendingDown,
      color: "red.600",
      bg: "red.50",
    },
    {
      label: "Net Business Position",
      value: overview.netBusinessPosition || 0,
      sub: `Liquid (Cash + Bank): ${formatCurrency(overview.netLiquidBalance || 0)}`,
      icon: MdSwapHoriz,
      color: (overview.netBusinessPosition || 0) >= 0 ? "purple.600" : "red.600",
      bg: "purple.50",
    },
  ];

  const allAccountRows = [
    {
      accountKey: "CASH",
      label: "Cash in Hand",
      openingBalance: cash.openingBalance || 0,
      totalIn: cash.totalIn || 0,
      totalOut: cash.totalOut || 0,
      pendingChequesIn: 0,
      pendingChequesOut: 0,
      currentBalance: cash.currentBalance || 0,
    },
    ...bankAccounts.map((b: any) => ({
      accountKey: b.accountName,
      label: b.accountName,
      openingBalance: b.openingBalance || 0,
      totalIn: b.totalIn || 0,
      totalOut: b.totalOut || 0,
      pendingChequesIn: b.pendingChequesIn || 0,
      pendingChequesOut: b.pendingChequesOut || 0,
      currentBalance: b.currentBalance || 0,
    })),
  ];

  return (
    <Stack gap={6}>
      <Grid templateColumns={{ base: "1fr", md: "repeat(3, 1fr)" }} gap={5}>
        {kpiCards.map((card) => (
          <GridItem key={card.label}>
            <Box
              p={5}
              bg="white"
              borderRadius="xl"
              borderWidth="1px"
              borderColor="brand.200"
              shadow="sm"
            >
              <HStack gap={4} align="start">
                <Box p={3} bg={card.bg} color={card.color} borderRadius="lg">
                  <card.icon size={24} />
                </Box>
                <Box flex="1">
                  <Text fontSize="xs" fontWeight="bold" color="gray.500" textTransform="uppercase">
                    {card.label}
                  </Text>
                  <Text fontSize="xl" fontWeight="bold" color="brand.900" mt={0.5}>
                    {formatCurrency(card.value)}
                  </Text>
                  <Text fontSize="xs" color="gray.500" mt={1}>
                    {card.sub}
                  </Text>
                </Box>
              </HStack>
            </Box>
          </GridItem>
        ))}
      </Grid>

      <Box
        bg="white"
        p={6}
        borderRadius="xl"
        borderWidth="1px"
        borderColor="brand.200"
        shadow="sm"
      >
        <HStack justify="space-between" mb={4} wrap="wrap" gap={3}>
          <Box>
            <Heading size="md" color="brand.900">
              Cash & Bank Accounts Position
            </Heading>
            <Text fontSize="xs" color="gray.500">
              Only approved transactions and cleared cheques affect current liquid balances
            </Text>
          </Box>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate("/settings")}
          >
            <MdSettings /> Configure Opening Balances
          </Button>
        </HStack>

        <Box overflowX="auto">
          <Table.Root size="sm" variant="line">
            <Table.Header>
              <Table.Row bg="gray.50">
                <Table.ColumnHeader>Account</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">Opening Balance</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">Total In (Cr)</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">Total Out (Dr)</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">Uncleared Cheques (In / Out)</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">Current Cleared Balance</Table.ColumnHeader>
                {onSelectAccount && (
                  <Table.ColumnHeader textAlign="center">Ledger</Table.ColumnHeader>
                )}
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {allAccountRows.map((row) => (
                <Table.Row key={row.accountKey} _hover={{ bg: "brand.50/50" }}>
                  <Table.Cell fontWeight="bold">
                    <HStack gap={2}>
                      <Text>{row.label}</Text>
                      {row.accountKey === "CASH" && (
                        <Badge colorPalette="green" size="xs" variant="subtle">
                          CASH
                        </Badge>
                      )}
                    </HStack>
                  </Table.Cell>
                  <Table.Cell textAlign="end">
                    {formatCurrency(row.openingBalance)}
                  </Table.Cell>
                  <Table.Cell textAlign="end" color="green.600" fontWeight="medium">
                    {formatCurrency(row.totalIn)}
                  </Table.Cell>
                  <Table.Cell textAlign="end" color="red.600" fontWeight="medium">
                    {formatCurrency(row.totalOut)}
                  </Table.Cell>
                  <Table.Cell textAlign="end" fontSize="xs" color="orange.600">
                    {row.accountKey === "CASH"
                      ? "-"
                      : `+${formatCurrency(row.pendingChequesIn)} / -${formatCurrency(row.pendingChequesOut)}`}
                  </Table.Cell>
                  <Table.Cell textAlign="end" fontWeight="bold" color={row.currentBalance >= 0 ? "brand.900" : "red.600"}>
                    {formatCurrency(row.currentBalance)}
                  </Table.Cell>
                  {onSelectAccount && (
                    <Table.Cell textAlign="center">
                      <Button
                        size="xs"
                        variant="subtle"
                        colorPalette="brand"
                        onClick={() => onSelectAccount(row.accountKey)}
                      >
                        Open Ledger
                      </Button>
                    </Table.Cell>
                  )}
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Box>
      </Box>
    </Stack>
  );
};
