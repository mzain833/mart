import { useEffect, useId, useRef, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";

import useDebouncedValue from "../../hooks/useDebouncedValue";

import "./filter-bar.css";

/**
 * Search + select + date range filter bar.
 * `selects`: [{ key, label, value, options: [{ value, label }] }]
 * Search input calls `onSearchChange` after a 300ms debounce. Omit
 * `onSearchChange` to show only the selects/date controls.
 */
export function FilterBar({
  searchValue = "",
  onSearchChange,
  searchPlaceholder = "Search...",
  searchLabel = "Search",
  selects = [],
  onSelectChange,
  fromDate = "",
  toDate = "",
  onDateChange,
  onClear,
  hasActiveFilters = false,
  children,
  className = "",
}) {
  const idPrefix = useId();
  const [draftSearch, setDraftSearch] = useState(searchValue);
  const debouncedSearch = useDebouncedValue(draftSearch, 300);

  const onSearchChangeRef = useRef(onSearchChange);
  const didMountRef = useRef(false);

  useEffect(() => {
    onSearchChangeRef.current = onSearchChange;
  }, [onSearchChange]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }

    onSearchChangeRef.current?.(debouncedSearch);
  }, [debouncedSearch]);

  const submitSearch = () => {
    onSearchChangeRef.current?.(draftSearch);
  };

  const handleClear = () => {
    setDraftSearch("");
    onClear?.();
  };

  return (
    <section
      className={`nx-filter-bar ${className}`}
      aria-label="Filters"
    >
      {onSearchChange && (
        <form
          className="nx-filter-bar__search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            submitSearch();
          }}
        >
          <Search size={17} className="nx-filter-bar__search-icon" />
          <input
            type="search"
            value={draftSearch}
            onChange={(event) => setDraftSearch(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
          />
          {draftSearch && (
            <button
              type="button"
              className="nx-filter-bar__clear-search"
              onClick={() => {
                setDraftSearch("");
                onSearchChangeRef.current?.("");
              }}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
          <button type="submit" className="nx-btn nx-btn--primary nx-btn--sm">
            Search
          </button>
        </form>
      )}

      <div className="nx-filter-bar__controls">
        <span className="nx-filter-bar__icon" aria-hidden="true">
          <SlidersHorizontal size={16} />
        </span>

        {selects.map((select) => (
          <div className="nx-filter-bar__field" key={select.key}>
            <label htmlFor={`${idPrefix}-${select.key}`}>
              {select.label}
            </label>
            <select
              id={`${idPrefix}-${select.key}`}
              className="nx-select"
              value={select.value ?? ""}
              onChange={(event) =>
                onSelectChange?.(select.key, event.target.value)
              }
            >
              {select.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        ))}

        {onDateChange && (
          <>
            <div className="nx-filter-bar__field">
              <label htmlFor={`${idPrefix}-from`}>From</label>
              <input
                id={`${idPrefix}-from`}
                type="date"
                className="nx-input"
                value={fromDate}
                onChange={(event) => onDateChange("from", event.target.value)}
              />
            </div>

            <div className="nx-filter-bar__field">
              <label htmlFor={`${idPrefix}-to`}>To</label>
              <input
                id={`${idPrefix}-to`}
                type="date"
                className="nx-input"
                value={toDate}
                min={fromDate || undefined}
                onChange={(event) => onDateChange("to", event.target.value)}
              />
            </div>
          </>
        )}

        {children}

        <button
          type="button"
          className="nx-filter-bar__clear"
          onClick={handleClear}
          disabled={!hasActiveFilters}
        >
          <X size={15} />
          Clear
        </button>
      </div>
    </section>
  );
}

export default FilterBar;
