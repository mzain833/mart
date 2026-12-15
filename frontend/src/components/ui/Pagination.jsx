import { ChevronLeft, ChevronRight } from "lucide-react";

import "./pagination.css";

const getPaginationValue = (pagination, key, fallback) =>
  pagination?.[key] ?? fallback;

export function Pagination({ pagination, onChange, className = "" }) {
  const page = Math.max(getPaginationValue(pagination, "page", 1), 1);
  const pages = Math.max(getPaginationValue(pagination, "pages", 1), 1);
  const total = getPaginationValue(pagination, "total", 0);
  const hasPreviousPage =
    pagination?.hasPreviousPage ?? page > 1;
  const hasNextPage = pagination?.hasNextPage ?? page < pages;

  const goTo = (nextPage) => {
    if (nextPage < 1 || nextPage > pages || nextPage === page) {
      return;
    }

    onChange?.(nextPage);
  };

  return (
    <nav className={`nx-pagination ${className}`} aria-label="Pagination">
      <span className="nx-pagination__summary">
        Page <strong>{page}</strong> of <strong>{pages}</strong>
        {total > 0 && (
          <>
            {" "}
            · {Number(total).toLocaleString("en-PK")} total
          </>
        )}
      </span>

      <div className="nx-pagination__controls">
        <button
          type="button"
          className="nx-pagination__button"
          onClick={() => goTo(page - 1)}
          disabled={!hasPreviousPage}
          aria-label="Previous page"
        >
          <ChevronLeft size={16} />
          Previous
        </button>

        <span className="nx-pagination__current" aria-live="polite">
          {page} / {pages}
        </span>

        <button
          type="button"
          className="nx-pagination__button"
          onClick={() => goTo(page + 1)}
          disabled={!hasNextPage}
          aria-label="Next page"
        >
          Next
          <ChevronRight size={16} />
        </button>
      </div>
    </nav>
  );
}

export default Pagination;
