import { useState } from "react";
import {
  Box,
  Button,
  Field,
  HStack,
  Icon,
  Input,
  Stack,
  Text,
  VStack,
} from "@chakra-ui/react";
import { MdDeleteForever, MdWarningAmber } from "react-icons/md";
import { CustomModal } from "@/components/ui/CustomModal";
import { useCleanupSystemDataMutation } from "@/store/apiSlice";
import { toast } from "@/utils/toast";

export const SystemDataCleanup = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [cleanupSystemData, { isLoading }] = useCleanupSystemDataMutation();

  const handleResetModal = () => {
    setIsOpen(false);
    setConfirmation("");
    setPassword("");
  };

  const handleCleanupConfirm = async () => {
    if (confirmation.trim().toUpperCase() !== "CLEANUP") {
      toast.error("Type CLEANUP to confirm data deletion");
      return;
    }
    if (!password.trim()) {
      toast.error("Please enter your Super Admin password");
      return;
    }

    try {
      await cleanupSystemData({
        confirmation: confirmation.trim(),
        password: password.trim(),
      }).unwrap();
      toast.success(
        "All business data cleaned up successfully. Super Admin login and settings preserved.",
      );
      handleResetModal();
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast.error(err?.data?.message || "Failed to clean up system data");
    }
  };

  return (
    <Box
      bg="white"
      p={6}
      borderRadius="xl"
      border="1px solid"
      borderColor="red.200"
      shadow="sm"
    >
      <VStack align="stretch" gap={5}>
        <Box>
          <HStack gap={2} mb={1}>
            <Icon as={MdWarningAmber} color="red.600" boxSize={5} />
            <Text fontSize="lg" fontWeight="bold" color="red.700">
              System Data Cleanup
            </Text>
          </HStack>
          <Text color="gray.600" fontSize="sm">
            Permanently remove all business transactions, sales, returns, purchase orders, bills, payments, inventory, customers, suppliers, references, expenses, salaries, notifications, and non-Super Admin users. Preserves your Super Admin credentials, company profile, role permissions, and general settings.
          </Text>
        </Box>

        <HStack justify="space-between" align="center" wrap="wrap" gap={3}>
          <Text fontSize="xs" fontWeight="semibold" color="red.600">
            Super Admin password and typed confirmation are required.
          </Text>
          <Button
            colorPalette="red"
            variant="solid"
            size="md"
            onClick={() => setIsOpen(true)}
          >
            <Icon as={MdDeleteForever} mr={1} /> Clean Up All Data
          </Button>
        </HStack>
      </VStack>

      <CustomModal
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) handleResetModal();
        }}
        title="Confirm Full System Data Cleanup"
        onConfirm={handleCleanupConfirm}
        confirmLabel={isLoading ? "Cleaning..." : "Erase Business Data"}
        width="md"
      >
        <Stack gap={4}>
          <Box
            p={3}
            bg="red.50"
            borderRadius="lg"
            borderWidth="1px"
            borderColor="red.200"
          >
            <Text fontSize="xs" color="red.800" fontWeight="medium">
              This action is irreversible. All operational records (inventory, customers, suppliers, sales, purchases, references, employees except Super Admin, expenses, payroll, and accounting vouchers) will be permanently deleted, and opening balances reset to zero.
            </Text>
          </Box>

          <Field.Root required>
            <Field.Label fontSize="xs" fontWeight="bold">
              Type CLEANUP to confirm *
            </Field.Label>
            <Input
              size="sm"
              placeholder="CLEANUP"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            />
          </Field.Root>

          <Field.Root required>
            <Field.Label fontSize="xs" fontWeight="bold">
              Super Admin Password *
            </Field.Label>
            <Input
              size="sm"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field.Root>
        </Stack>
      </CustomModal>
    </Box>
  );
};
