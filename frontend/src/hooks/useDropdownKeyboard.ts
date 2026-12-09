import { useCallback, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

interface UseDropdownKeyboardOptions<T> {
  items: T[];
  isOpen: boolean;
  onSelect: (item: T) => void;
  onClose?: () => void;
  onAltC?: () => void;
}

export function useDropdownKeyboard<T>({
  items,
  isOpen,
  onSelect,
  onClose,
  onAltC,
}: UseDropdownKeyboardOptions<T>) {
  const [navState, setNavState] = useState({
    count: items.length,
    isOpen,
    index: 0,
  });
  const itemRefs = useRef<Record<number, HTMLElement | null>>({});

  const activeRawIndex =
    navState.count === items.length && navState.isOpen === isOpen
      ? navState.index
      : 0;

  const highlightedIndex =
    items.length === 0
      ? -1
      : Math.min(Math.max(activeRawIndex, 0), items.length - 1);

  const setHighlightedIndex = useCallback(
    (index: number) => {
      setNavState({ count: items.length, isOpen, index });
    },
    [items.length, isOpen],
  );

  const scrollIntoView = useCallback((index: number) => {
    const el = itemRefs.current[index];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest" });
    }
  }, []);

  const setItemRef = useCallback(
    (index: number) => (el: HTMLElement | null) => {
      itemRefs.current[index] = el;
    },
    [],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      if (
        onAltC &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (e.code === "KeyC" || e.key.toLowerCase() === "c")
      ) {
        e.preventDefault();
        e.stopPropagation();
        onAltC();
        return;
      }

      if (e.key === "ArrowDown") {
        if (!isOpen || items.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const next = highlightedIndex < 0 ? 0 : (highlightedIndex + 1) % items.length;
        setHighlightedIndex(next);
        scrollIntoView(next);
        return;
      }

      if (e.key === "ArrowUp") {
        if (!isOpen || items.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const next =
          highlightedIndex <= 0 ? items.length - 1 : highlightedIndex - 1;
        setHighlightedIndex(next);
        scrollIntoView(next);
        return;
      }

      if (e.key === "Enter") {
        if (!isOpen || items.length === 0) return;
        const targetIndex = highlightedIndex >= 0 ? highlightedIndex : 0;
        const target = items[targetIndex];
        if (!target) return;
        e.preventDefault();
        e.stopPropagation();
        onSelect(target);
        return;
      }

      if (e.key === "Escape") {
        if (!isOpen) return;
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
        return;
      }

      e.stopPropagation();
    },
    [
      highlightedIndex,
      isOpen,
      items,
      onAltC,
      onClose,
      onSelect,
      scrollIntoView,
      setHighlightedIndex,
    ],
  );

  return {
    highlightedIndex,
    setHighlightedIndex,
    setItemRef,
    handleKeyDown,
  };
}
