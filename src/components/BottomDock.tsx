import "../custom.css";
import PlaylistTrack from "./PlaylistTrack";
import { cn } from "../utils/cn";
import { pageSlots } from "../utils/pageSlots";

type Props = {
  currentPage: number;
  totalPages: number;
  handlePageChange: (page: number) => void;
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

function BottomDock({ currentPage, totalPages, handlePageChange }: Props) {
  return (
    <div
      data-prevent-gallery-marquee
      className="shrink-0 min-w-0 overflow-x-clip overflow-y-visible wp-bottom-dock neo-bottom-dock"
    >
      {/* Pagination row */}
      {totalPages > 1 && (
        <div className="px-3 py-1">
          <ul className="pagination" aria-label="Gallery pages">
            <PageButton
              label="«"
              ariaLabel="Previous page"
              disabled={currentPage <= 1}
              onClick={() => handlePageChange(currentPage - 1)}
            />
            {pageSlots(currentPage, totalPages).map((slot, position) =>
              typeof slot === "number" ? (
                <PageButton
                  key={position}
                  label={String(slot)}
                  ariaLabel={`Page ${slot}`}
                  active={slot === currentPage}
                  onClick={() => handlePageChange(slot)}
                />
              ) : (
                <PageButton key={position} label="…" ariaLabel="More pages" disabled />
              ),
            )}
            <PageButton
              label="»"
              ariaLabel="Next page"
              disabled={currentPage >= totalPages}
              onClick={() => handlePageChange(currentPage + 1)}
            />
          </ul>
        </div>
      )}

      {/* Playlist header + mini-card strip */}
      <div className="border-t border-base-content/10 bg-chrome">
        <PlaylistTrack />
      </div>
    </div>
  );
}

export default BottomDock;
