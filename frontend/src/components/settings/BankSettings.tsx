import { useState, useEffect } from "react";
import {
  Box,
  Heading,
  Field,
  Input,
  HStack,
  Flex,
  Stack,
  Text,
  Circle,
  VStack,
  IconButton,
} from "@chakra-ui/react";
import { Button } from "@/components/ui/button";
import {
  MdAccountBalance,
  MdAdd,
  MdDeleteOutline,
  MdSave,
  MdEdit,
  MdClose,
} from "react-icons/md";
import { toast } from "@/utils/toast";

interface BankSettingsProps {
  initialBanks: string;
  initialCashOpening?: string;
  initialBankOpenings?: string;
  onSave: (data: any) => Promise<void>;
}

const parseJsonSafe = <T,>(raw: string | undefined, fallback: T): T => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export const BankSettings = ({
  initialBanks,
  initialCashOpening = "0",
  initialBankOpenings = "{}",
  onSave,
}: BankSettingsProps) => {
  const [banks, setBanks] = useState<string[]>([]);
  const [cashOpening, setCashOpening] = useState<string>("0");
  const [bankOpenings, setBankOpenings] = useState<Record<string, string>>({});
  const [newBank, setNewBank] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const syncFromProps = () => {
    setBanks(parseJsonSafe<string[]>(initialBanks, []));
    setCashOpening(String(initialCashOpening ?? "0"));
    const parsedOpenings = parseJsonSafe<Record<string, number>>(
      initialBankOpenings,
      {},
    );
    const asStrings: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsedOpenings || {})) {
      asStrings[k] = String(v ?? 0);
    }
    setBankOpenings(asStrings);
  };

  useEffect(() => {
    if (!isEditing) {
      syncFromProps();
    }
  }, [initialBanks, initialCashOpening, initialBankOpenings, isEditing]);

  const handleCancel = () => {
    syncFromProps();
    setNewBank("");
    setIsEditing(false);
  };

  const handleAddBank = () => {
    const trimmed = newBank.trim();
    if (!trimmed) {
      toast.error("Bank name cannot be empty!");
      return;
    }
    if (banks.includes(trimmed)) {
      toast.error("This bank is already added!");
      return;
    }
    setBanks([...banks, trimmed]);
    setBankOpenings({ ...bankOpenings, [trimmed]: "0" });
    setNewBank("");
  };

  const handleRemoveBank = (name: string) => {
    setBanks(banks.filter((b) => b !== name));
    const next = { ...bankOpenings };
    delete next[name];
    setBankOpenings(next);
  };

  const handleSave = async () => {
    setIsLoading(true);
    try {
      const numericBankOpenings: Record<string, number> = {};
      for (const b of banks) {
        numericBankOpenings[b] = Number(bankOpenings[b]) || 0;
      }
      await onSave({
        group: "accounting",
        settings: {
          bank_list: JSON.stringify(banks),
          cash_opening_balance: String(Number(cashOpening) || 0),
          bank_opening_balances: JSON.stringify(numericBankOpenings),
        },
      });
      setIsEditing(false);
    } catch (error) {
      toast.error("Failed to save bank settings");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Box
      p={6}
      bg="white"
      shadow="md"
      borderRadius="xl"
      borderWidth="1px"
      borderColor="brand.200"
    >
      <Flex mb={6} justify="space-between" align="center">
        <HStack gap={3}>
          <Circle size="10" bg="brand.100" color="brand.600">
            <MdAccountBalance size={20} />
          </Circle>
          <Box>
            <Heading size="md" color="brand.800">
              Bank Accounts
            </Heading>
            <Text fontSize="xs" color="fg.muted">
              Manage bank accounts for accounting vouchers
            </Text>
          </Box>
        </HStack>

        <HStack gap={3}>
          {isEditing && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleCancel}
              disabled={isLoading}
            >
              <MdClose /> Cancel
            </Button>
          )}
          <Button
            size="sm"
            variant={isEditing ? "solid" : "outline"}
            colorPalette="brand"
            onClick={isEditing ? handleSave : () => setIsEditing(true)}
            loading={isLoading}
            gap={2}
          >
            {isEditing ? (
              <>
                <MdSave /> Save Changes
              </>
            ) : (
              <>
                <MdEdit /> Edit Banks
              </>
            )}
          </Button>
        </HStack>
      </Flex>

      <Stack gap={6}>
        <Field.Root disabled={!isEditing}>
          <Field.Label fontWeight="bold" color="brand.800">
            Cash in Hand — Opening Balance (₹)
          </Field.Label>
          <Input
            type="number"
            placeholder="0"
            value={cashOpening}
            disabled={!isEditing}
            onChange={(e) => setCashOpening(e.target.value)}
            onWheel={(e) => (e.target as HTMLInputElement).blur()}
          />
        </Field.Root>

        <Field.Root disabled={!isEditing}>
          <Field.Label fontWeight="bold" color="brand.800">
            Add New Bank
          </Field.Label>
          <HStack width="full">
            <Input
              placeholder="e.g. HDFC Bank - 1234"
              value={newBank}
              disabled={!isEditing}
              onChange={(e) => setNewBank(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAddBank()}
            />
            <Button
              variant="subtle"
              colorPalette="blue"
              onClick={handleAddBank}
              disabled={!isEditing}
            >
              <MdAdd /> Add
            </Button>
          </HStack>
        </Field.Root>

        <Box>
          <Text fontSize="sm" fontWeight="bold" color="brand.800" mb={3}>
            Added Banks &amp; Opening Balances ({banks.length})
          </Text>
          {banks.length === 0 ? (
            <Box
              p={8}
              textAlign="center"
              borderRadius="lg"
              borderWidth="1px"
              borderStyle="dashed"
              bg="gray.50"
            >
              <Text fontSize="sm" color="fg.muted">
                No banks added yet.
              </Text>
            </Box>
          ) : (
            <VStack gap={2} align="stretch">
              {banks.map((bank, index) => (
                <HStack
                  key={index}
                  p={3}
                  bg="gray.50"
                  borderRadius="lg"
                  borderWidth="1px"
                  borderColor="gray.100"
                  justify="space-between"
                  gap={3}
                >
                  <Text fontSize="sm" fontWeight="medium" flex="1">
                    {bank}
                  </Text>
                  <HStack gap={2}>
                    <Text fontSize="xs" color="gray.500" whiteSpace="nowrap">
                      Opening ₹
                    </Text>
                    <Input
                      size="xs"
                      type="number"
                      w="130px"
                      bg="white"
                      disabled={!isEditing}
                      value={bankOpenings[bank] ?? "0"}
                      onChange={(e) =>
                        setBankOpenings({
                          ...bankOpenings,
                          [bank]: e.target.value,
                        })
                      }
                      onWheel={(e) => (e.target as HTMLInputElement).blur()}
                    />
                  </HStack>
                  {isEditing && (
                    <IconButton
                      size="xs"
                      variant="ghost"
                      colorPalette="red"
                      aria-label="Delete bank"
                      onClick={() => handleRemoveBank(bank)}
                    >
                      <MdDeleteOutline />
                    </IconButton>
                  )}
                </HStack>
              ))}
            </VStack>
          )}
        </Box>
      </Stack>
    </Box>
  );
};
