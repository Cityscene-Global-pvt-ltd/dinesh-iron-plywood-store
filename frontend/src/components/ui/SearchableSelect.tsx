import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Box, Button, Input, Portal, Text, chakra } from "@chakra-ui/react";
import { MdKeyboardArrowDown } from "react-icons/md";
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

const SIZE_HEIGHT: Record<"xs" | "sm" | "md" | "lg", string> = {
  xs: "28px",
  sm: "32px",
  md: "40px",
  lg: "44px",
};

const SIZE_FONT: Record<"xs" | "sm" | "md" | "lg", string> = {
  xs: "xs",
  sm: "sm",
  md: "sm",
  lg: "md",
};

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
  portalled = false,
  maxH = "260px",
  triggerBg = "white",
  triggerBorderColor = "gray.200",
  renderItem,
}: SearchableSelectProps<T>) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [lastMatchedOption, setLastMatchedOption] = useState<{
    value: string;
    label: string;
  } | null>(null);
  const [portalCoords, setPortalCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && searchInputRef.current === document.activeElement) {
        searchInputRef.current?.blur();
      }
      if (onOpenChange) onOpenChange(nextOpen);
      if (controlledOpen === undefined) setInternalOpen(nextOpen);
    },
    [controlledOpen, onOpenChange],
  );

  const selectedValue = value?.[0] || "";

  const matchedItem = useMemo(
    () => items.find((i) => i.value === selectedValue),
    [items, selectedValue],
  );

  const displayLabel = useMemo(() => {
    if (!selectedValue) return "";
    if (matchedItem?.label) return matchedItem.label;
    if (lastMatchedOption?.value === selectedValue) {
      return lastMatchedOption.label;
    }
    return selectedValue;
  }, [selectedValue, matchedItem, lastMatchedOption]);

  const [openUpwardInline, setOpenUpwardInline] = useState(false);

  const updateDropdownPlacement = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 240 && rect.top > 240;
    if (!portalled) {
      setOpenUpwardInline(openUpward);
      return;
    }
    setPortalCoords({
      top: openUpward ? rect.top - 4 : rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 220),
      openUpward,
    });
  }, [portalled]);

  useEffect(() => {
    if (!isOpen) return;
    const rafId = requestAnimationFrame(() => updateDropdownPlacement());
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const inWrapper = wrapperRef.current?.contains(target);
      const inContent = contentRef.current?.contains(target);
      if (!inWrapper && !inContent) {
        setOpen(false);
      }
    };

    const handleReposition = () => updateDropdownPlacement();

    document.addEventListener("mousedown", handleOutsideMouseDown);
    window.addEventListener("scroll", handleReposition, true);
    window.addEventListener("resize", handleReposition);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleOutsideMouseDown);
      window.removeEventListener("scroll", handleReposition, true);
      window.removeEventListener("resize", handleReposition);
    };
  }, [isOpen, setOpen, updateDropdownPlacement]);

  const handleSelectItem = useCallback(
    (item: T) => {
      setLastMatchedOption({ value: item.value, label: item.label });
      onSelect(item.value, item);
      onSearchChange("");
      setOpen(false);
      triggerRef.current?.focus();
    },
    [onSelect, onSearchChange, setOpen],
  );

  const handleClose = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, [setOpen]);

  const { highlightedIndex, setHighlightedIndex, setItemRef, handleKeyDown } =
    useDropdownKeyboard<T>({
      items,
      isOpen,
      onSelect: handleSelectItem,
      onClose: handleClose,
      onAltC: onCreateClick,
    });

  const dropdownBody = (
    <Box
      ref={contentRef}
      position={portalled ? "fixed" : "absolute"}
      top={
        portalled
          ? portalCoords
            ? `${portalCoords.top}px`
            : undefined
          : openUpwardInline
            ? undefined
            : "calc(100% + 4px)"
      }
      bottom={!portalled && openUpwardInline ? "calc(100% + 4px)" : undefined}
      left={portalled ? (portalCoords ? `${portalCoords.left}px` : 0) : 0}
      right={portalled ? undefined : 0}
      w={portalled && portalCoords ? `${portalCoords.width}px` : "full"}
      transform={
        portalled && portalCoords?.openUpward ? "translateY(-100%)" : undefined
      }
      maxH={maxH}
      overflowY="auto"
      bg="white"
      borderWidth="1px"
      borderColor="gray.200"
      borderRadius="md"
      shadow="lg"
      zIndex={2000}
    >
      <Box
        p={2}
        position="sticky"
        top={0}
        bg="white"
        zIndex={1}
        borderBottomWidth="1px"
        borderColor="gray.100"
      >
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
          <Text
            fontSize="xs"
            color="gray.500"
            mb={onCreateClick && createLabel ? 2 : 0}
          >
            {emptyText}
          </Text>
          {onCreateClick && createLabel && (
            <Button
              size="xs"
              colorPalette="brand"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                onCreateClick();
              }}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                onCreateClick();
              }}
            >
              {createLabel}
            </Button>
          )}
        </Box>
      ) : (
        <>
          <Box py={1}>
            {items.map((item, idx) => {
              const isHighlighted = idx === highlightedIndex;
              const isSelected = item.value === selectedValue;
              return (
                <Box
                  key={item.value}
                  ref={setItemRef(idx)}
                  px={3}
                  py={2}
                  cursor="pointer"
                  fontSize="sm"
                  bg={
                    isHighlighted
                      ? "brand.50"
                      : isSelected
                        ? "gray.50"
                        : "transparent"
                  }
                  fontWeight={isHighlighted || isSelected ? "semibold" : "normal"}
                  _hover={{ bg: "brand.50" }}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleSelectItem(item);
                  }}
                >
                  {renderItem ? renderItem(item) : item.label}
                </Box>
              );
            })}
          </Box>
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
                  setOpen(false);
                  onCreateClick();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  onCreateClick();
                }}
              >
                {footerActionLabel}
              </Button>
            </Box>
          )}
        </>
      )}
    </Box>
  );

  return (
    <Box ref={wrapperRef} position="relative" w="full">
      <chakra.button
        ref={triggerRef}
        type="button"
        w="full"
        minH={SIZE_HEIGHT[size]}
        px={3}
        py={1.5}
        display="flex"
        alignItems="center"
        justifyContent="space-between"
        gap={2}
        bg={disabled ? "gray.100" : triggerBg}
        borderWidth="1px"
        borderColor={isOpen ? "brand.500" : triggerBorderColor}
        borderRadius="md"
        fontSize={SIZE_FONT[size]}
        textAlign="left"
        cursor={disabled ? "not-allowed" : "pointer"}
        opacity={disabled ? 0.6 : 1}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen(!isOpen);
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
            if (!isOpen) {
              e.preventDefault();
              setOpen(true);
            }
          } else if (e.key === "Escape" && isOpen) {
            e.preventDefault();
            handleClose();
          }
        }}
      >
        <Text
          flex="1"
          truncate
          color={displayLabel ? "gray.800" : "gray.400"}
          fontWeight={displayLabel ? "medium" : "normal"}
        >
          {displayLabel || placeholder}
        </Text>
        <Box
          color="gray.500"
          flexShrink={0}
          transform={isOpen ? "rotate(180deg)" : undefined}
          transition="transform 0.15s"
        >
          <MdKeyboardArrowDown size={18} />
        </Box>
      </chakra.button>

      {isOpen &&
        !disabled &&
        (portalled ? <Portal>{dropdownBody}</Portal> : dropdownBody)}
    </Box>
  );
}
