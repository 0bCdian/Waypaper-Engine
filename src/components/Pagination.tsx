import "../custom.css";
import { cn } from "../utils/cn";
import { pageSlots } from "../utils/pageSlots";

type Props = {
  label: string;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

function PageButton({
  label,
  ariaLabel,
  active = false,
  disabled = false,
  onClick,
}: {
  label: string;
  ariaLabel: string;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <li className={cn("page-item", active && "active", disabled && "disabled")}>
      <button
        type="button"
        className="page-link"
        aria-label={ariaLabel}
        aria-current={active ? "page" : undefined}
        disabled={disabled}
        onClick={onClick}
      >
        {label}
      </button>
    </li>
  );
}

function Pagination({ label, currentPage, totalPages, onPageChange }: Props) {
  return (
    <ul className="pagination" aria-label={label}>
      <PageButton
        label="«"
        ariaLabel="Previous page"
        disabled={currentPage <= 1}
        onClick={() => onPageChange(currentPage - 1)}
      />
      {pageSlots(currentPage, totalPages).map((slot, position) =>
        typeof slot === "number" ? (
          <PageButton
            key={position}
            label={String(slot)}
            ariaLabel={`Page ${slot}`}
            active={slot === currentPage}
            onClick={() => onPageChange(slot)}
          />
        ) : (
          <PageButton key={position} label="…" ariaLabel="More pages" disabled />
        ),
      )}
      <PageButton
        label="»"
        ariaLabel="Next page"
        disabled={currentPage >= totalPages}
        onClick={() => onPageChange(currentPage + 1)}
      />
    </ul>
  );
}

export default Pagination;
