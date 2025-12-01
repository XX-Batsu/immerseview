import React, { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

/**
 * Menu-item type definition.
 */
export type MenuItem = {
  /** Displayed label (optional when separator is true). */
  label?: string;
  /** Click callback. */
  onClick?: () => void;
  /** Submenu items (expand to the right). */
  submenu?: MenuItem[];
  /** Whether disabled. */
  disabled?: boolean;
  /** Divider (renders a separator line above this item). */
  separator?: boolean;
};

/**
 * Props for the context-menu component.
 */
export interface ContextMenuProps {
  /** Array of menu items. */
  items: MenuItem[];
  /** Menu position (relative to the window). */
  position: { x: number; y: number };
  /** Callback to close the menu. */
  onClose: () => void;
  /** Ref to the parent menu (used to position the submenu). */
  parentRef?: React.RefObject<HTMLDivElement>;
  /** Menu level (used for z-index calculation). */
  level?: number;
}

/**
 * Context-menu component.
 * Supports single-click triggers and rightward-expanding submenus.
 */
export const ContextMenu: React.FC<ContextMenuProps> = ({
  items,
  position,
  onClose,
  parentRef,
  level = 0,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [submenuPosition, setSubmenuPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const leaveTimerRef = useRef<NodeJS.Timeout | null>(null);

  // compute the menu width (wide enough for the longest option)
  const calculateMenuWidth = () => {
    if (!menuRef.current) return 200;
    const items = menuRef.current.querySelectorAll(".menu-item");
    let maxWidth = 200; // minimum width
    items.forEach((item) => {
      const width = item.scrollWidth;
      if (width > maxWidth) maxWidth = width;
    });
    return maxWidth + 40; // add space for padding and the arrow icon
  };

  // handle outside-click to close the menu
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      
      // check whether the click was on a dialog (TagEditDialog or TagManagerView)
      const isDialogClick = target instanceof Element && 
        (target.closest('[data-dialog="tag-edit"]') || 
         target.closest('[data-dialog="tag-manager"]') ||
         target.closest('[data-dialog-content="tag-edit"]') ||
         target.closest('[data-dialog-content="tag-manager"]'));
      
      if (isDialogClick) {
        // click landed on a dialog — don't close the ContextMenu (let the dialog handle it)
        return;
      }
      
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        (!submenuRef.current ||
          !submenuRef.current.contains(target))
      ) {
        onClose();
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    // delay attaching the event listener to avoid firing immediately
    const timeout = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside, true);
      document.addEventListener("contextmenu", handleClickOutside, true);
      document.addEventListener("keydown", handleEscape, true);
    }, 0);

    return () => {
      clearTimeout(timeout);
      document.removeEventListener("mousedown", handleClickOutside, true);
      document.removeEventListener("contextmenu", handleClickOutside, true);
      document.removeEventListener("keydown", handleEscape, true);
    };
  }, [onClose]);

  // handle menu-item hover (to show the submenu)
  const handleItemHover = (index: number, item: MenuItem) => {
    // clear the previous deferred-clear timer
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }

    setHoveredIndex(index);
    if (item.submenu && item.submenu.length > 0 && menuRef.current) {
      const menuItem = menuRef.current.querySelector(
        `[data-item-index="${index}"]`
      ) as HTMLElement;
      if (menuItem) {
        const rect = menuItem.getBoundingClientRect();
        setSubmenuPosition({
          x: rect.right + 4, // 4px spacing
          y: rect.top,
        });
      }
    } else {
      setSubmenuPosition(null);
    }
  };

  // handle menu-item leave (defer clearing so the cursor can move onto a submenu)
  const handleItemLeave = (index: number) => {
    // clear the previous timer (if any)
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }

    // defer clearing hover state so the cursor can move onto a submenu
    leaveTimerRef.current = setTimeout(() => {
      if (hoveredIndex === index) {
        setHoveredIndex(null);
        setSubmenuPosition(null);
      }
      leaveTimerRef.current = null;
    }, 300); // increase the delay to 300ms
  };

  // handle mouse-enter on a submenu (clear the timer to keep hover state)
        const handleSubmenuEnter = () => {
          if (leaveTimerRef.current) {
            clearTimeout(leaveTimerRef.current);
            leaveTimerRef.current = null;
          }
        };

  // handle mouse-leave on a submenu (defer clearing hover state)
        const handleSubmenuLeave = () => {
          if (leaveTimerRef.current) {
            clearTimeout(leaveTimerRef.current);
            leaveTimerRef.current = null;
          }

          leaveTimerRef.current = setTimeout(() => {
            setHoveredIndex(null);
            setSubmenuPosition(null);
            leaveTimerRef.current = null;
          }, 300);
        };

  // clean up the timer when the component unmounts
  useEffect(() => {
    return () => {
      if (leaveTimerRef.current) {
        clearTimeout(leaveTimerRef.current);
        leaveTimerRef.current = null;
      }
    };
  }, []);

  // handle menu-item clicks
  const handleItemClick = (item: MenuItem) => {
    if (item.disabled) return;
    if (item.onClick) {
      item.onClick();
      // if it has a submenu, don't close the main menu; otherwise close it
      if (!item.submenu || item.submenu.length === 0) {
        onClose();
      }
    }
  };

  // compute the menu position to keep it inside the viewport
  const calculatePosition = () => {
    const menuWidth = calculateMenuWidth();
    const menuHeight = items.length * 32 + 8; // ~32px per item plus padding
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let x = position.x;
    let y = position.y;

    // if the menu would exceed the right edge, flip leftward
    if (x + menuWidth > viewportWidth) {
      x = viewportWidth - menuWidth - 10;
    }

    // if the menu would exceed the bottom edge, flip upward
    if (y + menuHeight > viewportHeight) {
      y = viewportHeight - menuHeight - 10;
    }

    // ensure we don't overflow the left and top edges
    x = Math.max(10, x);
    y = Math.max(10, y);

    return { x, y };
  };

  const finalPosition = calculatePosition();
  const zIndex = 1000 + level * 10; // deeper level -> higher z-index

  return (
    <>
      <div
        ref={menuRef}
        className="fixed bg-gray-800 border border-gray-700 rounded-md shadow-2xl py-1 min-w-[200px]"
        style={{
          left: `${finalPosition.x}px`,
          top: `${finalPosition.y}px`,
          zIndex,
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {items.map((item, index) => (
          <React.Fragment key={index}>
            {item.separator && index > 0 && (
              <div className="border-t border-gray-700 my-1" />
            )}
            {item.separator && !item.label ? null : ( // pure divider; don't render a menu item
              <div
                data-item-index={index}
                className={`menu-item flex items-center justify-between px-4 py-2 text-sm text-gray-200 cursor-pointer transition-colors ${
                  item.disabled
                    ? "opacity-50 cursor-not-allowed"
                    : "hover:bg-gray-700"
                }`}
                onMouseEnter={() => handleItemHover(index, item)}
                onMouseLeave={() => handleItemLeave(index)}
                onClick={() => handleItemClick(item)}
              >
                <span className="flex-1">{item.label || ""}</span>
                {item.submenu && item.submenu.length > 0 && (
                  <ChevronRight size={14} className="ml-2 text-gray-400" />
                )}
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      {}
      {hoveredIndex !== null &&
        items[hoveredIndex]?.submenu &&
        items[hoveredIndex].submenu!.length > 0 &&
        submenuPosition && (
          <div
            ref={submenuRef}
            onMouseEnter={handleSubmenuEnter}
            onMouseLeave={handleSubmenuLeave}
          >
            <ContextMenu
              items={items[hoveredIndex].submenu!}
              position={submenuPosition}
              onClose={onClose}
              parentRef={menuRef}
              level={level + 1}
            />
          </div>
        )}
    </>
  );
};
