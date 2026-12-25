import openImagesStore from "../../stores/openImagesStore";

function EmptyFolder() {
  return (
    <button
      type="button"
      aria-label="Add images"
      title="Add images"
      onClick={() => void openImagesStore.getState().openImages({ action: "file" })}
      className="group/empty col-span-full mx-auto my-[12vh] flex cursor-pointer items-center justify-center text-faint transition-colors hover:text-primary focus-visible:text-primary"
    >
      <svg viewBox="0 0 48 40" className="w-40" fill="none" stroke="currentColor" aria-hidden>
        <path
          strokeWidth={1.25}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M5 33V7a3 3 0 013-3h9l4 4h16a3 3 0 013 3v4M5 33l5.4-15.9A3 3 0 0113.2 15H43a2 2 0 011.9 2.6L40 34.9A3 3 0 0137.1 37H8a3 3 0 01-3-4z"
        />
        <path strokeWidth={1.75} strokeLinecap="round" d="M26 21v10M21 26h10" />
      </svg>
    </button>
  );
}

export default EmptyFolder;
