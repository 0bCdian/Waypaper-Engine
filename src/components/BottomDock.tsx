import Pagination from "./Pagination";
import PlaylistTrack from "./PlaylistTrack";

type Props = {
  currentPage: number;
  totalPages: number;
  handlePageChange: (page: number) => void;
};

function BottomDock({ currentPage, totalPages, handlePageChange }: Props) {
  return (
    <div
      data-prevent-gallery-marquee
      className="shrink-0 min-w-0 overflow-x-clip overflow-y-visible wp-bottom-dock neo-bottom-dock"
    >
      {/* Pagination row */}
      {totalPages > 1 && (
        <div className="px-3 py-1">
          <Pagination
            label="Gallery pages"
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
          />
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
