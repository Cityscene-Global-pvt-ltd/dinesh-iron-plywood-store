import {
  Box,
  Badge,
  Field,
  Grid,
  HStack,
  Input,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { Button } from "@/components/ui/button";
import { CustomModal } from "@/components/ui/CustomModal";
import { useState } from "react";
import { AdjustPointsModalProps } from "@/types/references";
import { useAdjustReferencePointsMutation } from "@/store/apiSlice";
import { toast } from "@/utils/toast";
import { getISTDateString } from "@/utils/dateUtils";

export const AdjustPointsModal = ({
  isOpen,
  onClose,
  reference,
  defaultType = "ADD",
  onSuccess,
}: AdjustPointsModalProps) => {
  const [adjustPoints, { isLoading }] = useAdjustReferencePointsMutation();

  const [type, setType] = useState<"ADD" | "SUBTRACT">(defaultType);
  const [points, setPoints] = useState<number | "">("");
  const [transactionDate, setTransactionDate] = useState<string>(
    getISTDateString(new Date()),
  );
  const [notes, setNotes] = useState<string>("");

  const totalPoints = Number(reference?.points || 0);
  const alreadyRedeemed = Number(reference?.redeemedPoints || 0);
  const availablePoints = Math.max(0, totalPoints - alreadyRedeemed);

  const resetForm = () => {
    setType(defaultType);
    setPoints("");
    setTransactionDate(getISTDateString(new Date()));
    setNotes("");
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const numPoints = Number(points) || 0;
  const isSubtractInvalid = type === "SUBTRACT" && numPoints > availablePoints;
  const projectedAvailable =
    type === "ADD"
      ? availablePoints + numPoints
      : Math.max(0, availablePoints - numPoints);

  const handleConfirm = async () => {
    if (!reference?.id) return;

    if (!numPoints || numPoints <= 0) {
      toast.error("Please enter valid points greater than 0");
      return;
    }

    if (isSubtractInvalid) {
      toast.error(
        `Cannot subtract more than available points (${availablePoints} pts available)`,
      );
      return;
    }

    if (!notes.trim()) {
      toast.error("Please enter a reason / remark for this adjustment");
      return;
    }

    try {
      await adjustPoints({
        id: reference.id,
        type,
        points: numPoints,
        transactionDate,
        notes: notes.trim(),
      }).unwrap();

      toast.success(
        `${type === "ADD" ? "Added" : "Subtracted"} ${numPoints} points for ${reference.name}`,
      );
      if (onSuccess) onSuccess();
      handleClose();
    } catch (err: unknown) {
      const apiErr = err as { data?: { message?: string }; message?: string };
      toast.error(
        apiErr?.data?.message || apiErr?.message || "Failed to adjust points",
      );
    }
  };

  return (
    <CustomModal
      title="Adjust Reference Points (Admin)"
      open={isOpen}
      onOpenChange={({ open }) => !open && handleClose()}
      onConfirm={handleConfirm}
      confirmLabel={type === "ADD" ? "+ Add Points" : "- Minus Points"}
      loading={isLoading}
    >
      <Stack gap={5}>
        {reference && (
          <Box
            p={4}
            bg="bg.muted"
            borderRadius="xl"
            borderWidth="1px"
            borderColor="brand.200"
          >
            <HStack justify="space-between" mb={2}>
              <Box>
                <Text fontSize="xs" color="brand.600" fontWeight="bold" textTransform="uppercase">
                  {reference.referenceNumber || "N/A"}
                </Text>
                <Text fontSize="lg" fontWeight="bold" color="brand.900">
                  {reference.name}
                </Text>
              </Box>
              <Badge
                colorPalette={availablePoints > 0 ? "green" : "gray"}
                variant="solid"
                size="md"
              >
                {availablePoints} pts available
              </Badge>
            </HStack>

            <Grid templateColumns="repeat(3, 1fr)" gap={2} pt={2} borderTopWidth="1px" borderColor="brand.100">
              <Box>
                <Text fontSize="2xs" color="gray.500" fontWeight="bold" textTransform="uppercase">
                  Current Total
                </Text>
                <Text fontSize="sm" fontWeight="bold" color="blue.600">
                  {totalPoints}
                </Text>
              </Box>
              <Box>
                <Text fontSize="2xs" color="gray.500" fontWeight="bold" textTransform="uppercase">
                  Redeemed
                </Text>
                <Text fontSize="sm" fontWeight="bold" color="orange.600">
                  {alreadyRedeemed}
                </Text>
              </Box>
              <Box>
                <Text fontSize="2xs" color="gray.500" fontWeight="bold" textTransform="uppercase">
                  After Adjustment
                </Text>
                <Text
                  fontSize="sm"
                  fontWeight="bold"
                  color={type === "ADD" ? "green.600" : "red.600"}
                >
                  {projectedAvailable} pts
                </Text>
              </Box>
            </Grid>
          </Box>
        )}

        <Field.Root required>
          <Field.Label>Adjustment Action *</Field.Label>
          <HStack gap={3} w="full">
            <Button
              flex={1}
              size="sm"
              variant={type === "ADD" ? "solid" : "outline"}
              colorPalette="green"
              onClick={() => setType("ADD")}
            >
              + Add Points
            </Button>
            <Button
              flex={1}
              size="sm"
              variant={type === "SUBTRACT" ? "solid" : "outline"}
              colorPalette="red"
              onClick={() => setType("SUBTRACT")}
            >
              - Minus Points
            </Button>
          </HStack>
        </Field.Root>

        <Grid templateColumns="1fr 1fr" gap={4}>
          <Field.Root required invalid={isSubtractInvalid}>
            <Field.Label>Points *</Field.Label>
            <Input
              type="number"
              min={1}
              placeholder="e.g. 500"
              value={points}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "") {
                  setPoints("");
                  return;
                }
                const parsed = Math.max(0, Math.round(Number(val) || 0));
                setPoints(parsed);
              }}
              onWheel={(e) => (e.target as HTMLInputElement).blur()}
              onKeyDown={(e) =>
                ["e", "E", "+", "-", "."].includes(e.key) && e.preventDefault()
              }
            />
            {isSubtractInvalid && (
              <Field.ErrorText fontSize="xs">
                Max removable points: {availablePoints}
              </Field.ErrorText>
            )}
          </Field.Root>

          <Field.Root required>
            <Field.Label>Date *</Field.Label>
            <Input
              type="date"
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
            />
          </Field.Root>
        </Grid>

        <Field.Root required>
          <Field.Label>Reason / Remarks *</Field.Label>
          <Textarea
            rows={3}
            placeholder={
              type === "ADD"
                ? "e.g. Bonus points credited / Tally reconciliation"
                : "e.g. Wrong entry deduction / Return adjustment"
            }
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field.Root>
      </Stack>
    </CustomModal>
  );
};
