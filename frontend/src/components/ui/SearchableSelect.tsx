import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Box, Button, Input, Text, createListCollection } from "@chakra-ui/react";
import {
  SelectContent,
  SelectItem,
  SelectRoot,
  SelectTrigger,
  SelectValueText,
} from "@/components/ui/select";
import { useDropdownKeyboard } from "@/hooks/useDropdownKeyboard";

export interface SearchableOption {
  label: string;
  value: string;
  [key: string]: unknown;
}

interface SearchableSelectProps<T extends SearchableOption> {
  items: T[];
  value: string[];
  onSelect: (value: string, item?: T) => void;
  searchValue: string;
  onSearchChange: (val: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  createLabel?: string;
  footerActionLabel?: string;
  onCreateClick?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  size?: "xs" | "sm" | "md" | "lg";
  portalled?: boolean;
  maxH?: string;
  triggerBg?: string;
  triggerBorderColor?: string;
  renderItem?: (item: T) => ReactNode;
}

export function SearchableSelect<T extends SearchableOption>({
  items,
  value,
  onSelect,
  searchValue,
  onSearchChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Search...",
  emptyText = "No matching results found",
  createLabel,
  footerActionLabel,
  onCreateClick,
  open: controlledOpen,
  onOpenChange,
  disabled = false,
  size = "md",
  portalled = true,
  maxH = "260px",
  triggerBg,
  triggerBorderColor,
  renderItem,
}: SearchableSelectProps<T>) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const searchInputRef = useRef<HTMLInputElement>(null);

  const setOpen = (nextOpen: boolean) => {
    if (onOpenChange) onOpenChange(nextOpen);
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
  };

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const collection = useMemo(
    () => createListCollection<T>({ items }),
    [items],
  );

  const handleSelectItem = (item: T) => {
    onSelect(item.value, item);
    onSearchChange("");
    setOpen(false);
  };

  const { highlightedIndex, setHighlightedIndex, setItemRef, handleKeyDown } =
    useDropdownKeyboard<T>({
      items,
      isOpen,
      onSelect: handleSelectItem,
      onClose: () => setOpen(false),
      onAltC: onCreateClick,
    });

  return (
    <SelectRoot
      size={size}
      collection={collection}
      open={isOpen}
      onOpenChange={(e) => setOpen(e.open)}
      value={value}
      onValueChange={(e) => {
        const selectedVal = e.value[0];
        if (!selectedVal) return;
        const matched = items.find((i) => i.value === selectedVal);
        onSelect(selectedVal, matched);
        onSearchChange("");
        setOpen(false);
      }}
      disabled={disabled}
    >
      <SelectTrigger bg={triggerBg} borderColor={triggerBorderColor}>
        <SelectValueText placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent portalled={portalled} maxH={maxH}>
        <Box p={2} position="sticky" top={0} bg="white" zIndex={1} borderBottomWidth="1px" borderColor="gray.100">
          <Input
            ref={searchInputRef}
            placeholder={searchPlaceholder}
            size="sm"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </Box>
        {items.length === 0 ? (
          <Box p={3} textAlign="center">
            <Text fontSize="xs" color="gray.500" mb={onCreateClick && createLabel ? 2 : 0}>
              {emptyText}
            </Text>
            {onCreateClick && createLabel && (
              <Button
                size="xs"
                colorPalette="brand"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onCreateClick();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onCreateClick();
                }}
              >
                {createLabel}
              </Button>
            )}
          </Box>
        ) : (
          <>
            {items.map((item, idx) => {
              const isHighlighted = idx === highlightedIndex;
              return (
                <SelectItem
                  key={item.value}
                  item={item}
                  ref={setItemRef(idx)}
                  bg={isHighlighted ? "brand.50" : undefined}
                  fontWeight={isHighlighted ? "semibold" : undefined}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                >
                  {renderItem ? renderItem(item) : item.label}
                </SelectItem>
              );
            })}
            {onCreateClick && footerActionLabel && (
              <Box
                p={2}
                borderTopWidth="1px"
                borderColor="gray.100"
                bg="gray.50"
              >
                <Button
                  size="xs"
                  width="full"
                  variant="ghost"
                  colorPalette="brand"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onCreateClick();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCreateClick();
                  }}
                >
                  {footerActionLabel}
                </Button>
              </Box>
            )}
          </>
        )}
      </SelectContent>
    </SelectRoot>
  );
}
