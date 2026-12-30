import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  ChevronDown,
  Info,
  Loader2,
  Search,
  UserRound,
  X,
} from "lucide-react";
import type { PlayerOption } from "../../shared/types";

interface PlayerSearchComboboxProps {
  activeKey?: string | null;
  autoFocus?: boolean;
  idPrefix: string;
  isBusy?: boolean;
  onClear?: () => void;
  onSearch: (key: string) => void;
  players: PlayerOption[];
  query: string;
  setQuery: (query: string) => void;
  variant?: "topbar" | "landing";
}

interface DropdownPosition {
  left: number;
  maxHeight: number;
  top: number;
  width: number;
}

export function PlayerSearchCombobox({
  activeKey = null,
  autoFocus = false,
  idPrefix,
  isBusy = false,
  onClear,
  onSearch,
  players,
  query,
  setQuery,
  variant = "topbar",
}: PlayerSearchComboboxProps) {
  const dropdownRef = useRef<HTMLDivElement>(null);
  const dropdownListRef = useRef<HTMLDivElement>(null);
  const skipInitialFocus = useRef(autoFocus);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [dropdownPosition, setDropdownPosition] =
    useState<DropdownPosition | null>(null);
  const [filterEnabled, setFilterEnabled] = useState(false);
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);
  const normalizedQuery = query.trim().toLocaleLowerCase("zh-CN");
  const visiblePlayers =
    filterEnabled && normalizedQuery
      ? players.filter((player) =>
          [player.key, player.displayName, player.rank ?? ""].some((value) =>
            value.toLocaleLowerCase("zh-CN").includes(normalizedQuery),
          ),
        )
      : players;
  const isLanding = variant === "landing";
  const listboxId = `${idPrefix}-options`;

  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !dropdownRef.current?.contains(target) &&
        !dropdownListRef.current?.contains(target)
      ) {
        setDropdownOpen(false);
        setActiveOptionIndex(-1);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [dropdownOpen]);

  useLayoutEffect(() => {
    if (!dropdownOpen) return;
    const updatePosition = () => {
      const anchor = dropdownRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const viewportPadding = 8;
      const gap = 7;
      const top = rect.bottom + gap;
      const availableHeight = Math.max(
        80,
        window.innerHeight - top - viewportPadding,
      );
      const width = Math.min(
        rect.width,
        window.innerWidth - viewportPadding * 2,
      );
      const left = Math.min(
        Math.max(rect.left, viewportPadding),
        window.innerWidth - width - viewportPadding,
      );
      setDropdownPosition({
        left,
        maxHeight: Math.min(420, availableHeight),
        top,
        width,
      });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [dropdownOpen]);

  function closeDropdown() {
    setDropdownOpen(false);
    setFilterEnabled(false);
    setActiveOptionIndex(-1);
  }

  function choosePlayer(player: PlayerOption) {
    closeDropdown();
    onSearch(player.key);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim();
    if (value) {
      closeDropdown();
      onSearch(value);
    }
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setDropdownOpen(true);
      setActiveOptionIndex((current) =>
        visiblePlayers.length
          ? Math.min(current + 1, visiblePlayers.length - 1)
          : -1,
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setDropdownOpen(true);
      setActiveOptionIndex((current) =>
        visiblePlayers.length ? Math.max(current - 1, 0) : -1,
      );
      return;
    }
    if (
      event.key === "Enter" &&
      dropdownOpen &&
      activeOptionIndex >= 0 &&
      visiblePlayers[activeOptionIndex]
    ) {
      event.preventDefault();
      choosePlayer(visiblePlayers[activeOptionIndex]);
      return;
    }
    if (event.key === "Escape") closeDropdown();
  }

  return (
    <div
      className={`player-search-wrap${isLanding ? " landing-search-wrap" : ""}`}
      ref={dropdownRef}
    >
      <form
        className={isLanding ? "landing-search" : "player-search"}
        onSubmit={handleSubmit}
      >
        <Search size={isLanding ? 20 : 18} aria-hidden="true" />
        <input
          aria-activedescendant={
            dropdownOpen && activeOptionIndex >= 0
              ? `${idPrefix}-option-${activeOptionIndex}`
              : undefined
          }
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-expanded={dropdownOpen}
          aria-label="输入游戏 ID"
          aria-haspopup="listbox"
          autoComplete="off"
          autoFocus={autoFocus}
          onChange={(event) => {
            setQuery(event.target.value);
            setFilterEnabled(true);
            setDropdownOpen(true);
            setActiveOptionIndex(-1);
          }}
          onClick={() => {
            if (!dropdownOpen) {
              setFilterEnabled(false);
              setDropdownOpen(true);
            }
          }}
          onFocus={() => {
            if (skipInitialFocus.current) {
              skipInitialFocus.current = false;
              return;
            }
            setFilterEnabled(false);
            setDropdownOpen(true);
          }}
          onKeyDown={handleSearchKeyDown}
          placeholder="输入游戏 ID，如 Orange#54063"
          role="combobox"
          spellCheck={false}
          value={query}
        />
        <button
          aria-expanded={dropdownOpen}
          aria-label="展开候选玩家"
          className="search-dropdown-toggle"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setFilterEnabled(false);
            setActiveOptionIndex(-1);
            setDropdownOpen((current) => !current);
          }}
          type="button"
        >
          <ChevronDown
            className={dropdownOpen ? "is-open" : undefined}
            size={isLanding ? 17 : 15}
          />
        </button>
        {query ? (
          <button
            aria-label={isLanding ? "清空输入" : "清空并返回搜索首页"}
            className="search-clear"
            onClick={() => {
              closeDropdown();
              if (onClear) {
                onClear();
              } else {
                setQuery("");
              }
            }}
            type="button"
          >
            <X size={15} />
          </button>
        ) : null}
        <button
          aria-label="查询竞技战绩"
          className="search-submit"
          disabled={!query.trim() || isBusy}
          type="submit"
        >
          {isBusy ? (
            <Loader2 className="spin" size={17} />
          ) : (
            <>
              {isLanding ? "开始查询" : null}
              <ArrowRight size={17} />
            </>
          )}
        </button>
      </form>

      {dropdownOpen &&
      dropdownPosition &&
      typeof document !== "undefined"
        ? createPortal(
            <div
              aria-label="候选玩家"
              className="player-dropdown player-dropdown-portal"
              id={listboxId}
              ref={dropdownListRef}
              role="listbox"
              style={{
                left: dropdownPosition.left,
                maxHeight: dropdownPosition.maxHeight,
                top: dropdownPosition.top,
                width: dropdownPosition.width,
              }}
            >
              {visiblePlayers.length ? (
                visiblePlayers.map((player, index) => (
                  <button
                    aria-label={`${player.key}${player.available ? "" : "，当前不可用，点击查看后端提示"}`}
                    aria-selected={
                      activeOptionIndex === index || player.key === activeKey
                    }
                    className={`player-dropdown-option${player.key === activeKey ? " is-active" : ""}${activeOptionIndex === index ? " is-highlighted" : ""}${player.available ? "" : " is-unavailable"}`}
                    id={`${idPrefix}-option-${index}`}
                    key={`${player.source}-${player.key}`}
                    onClick={() => choosePlayer(player)}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveOptionIndex(index)}
                    role="option"
                    type="button"
                  >
                    <span className="player-dropdown-icon">
                      {player.available ? (
                        <UserRound size={15} />
                      ) : (
                        <Info size={15} />
                      )}
                    </span>
                    <span className="player-dropdown-copy">
                      <strong>{player.displayName}</strong>
                      <small>
                        {player.available
                          ? player.rank || "可查询"
                          : "当前不可用"}
                      </small>
                    </span>
                    {player.key === activeKey ? (
                      <span className="player-dropdown-current">当前</span>
                    ) : null}
                  </button>
                ))
              ) : (
                <p className="player-dropdown-empty">
                  没有匹配的候选玩家。
                </p>
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
