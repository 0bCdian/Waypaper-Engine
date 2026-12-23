import { useImagesStore } from "../stores/images";
import { useEffect, useRef } from "react";
import { useForm } from "@tanstack/react-form";
import { parseResolution } from "../utils/utilities";
import type { advancedFilters, resolutionConstraints } from "../types/rendererTypes";
import Modal, { type ModalHandle } from "./Modal";
import { useModalStore } from "../stores/modalStore";
import { cn } from "../utils/cn";

const AdvancedFiltersModal = () => {
  const containerRef = useRef<ModalHandle>(null);

  useEffect(() => {
    if (containerRef.current) {
      useModalStore.getState().register("AdvancedFiltersModal", containerRef.current);
    }
    return () => useModalStore.getState().unregister("AdvancedFiltersModal");
  }, []);

  const filters = useImagesStore((s) => s.filters);

  const form = useForm({
    defaultValues: {
      resolutionConstraint: filters.advancedFilters.resolution.constraint,
      width: String(filters.advancedFilters.resolution.width),
      height: String(filters.advancedFilters.resolution.height),
    },
    onSubmit: ({ value }) => {
      const { width, height, resolutionConstraint } = value;
      const { width: parsedWidth, height: parsedHeight } = parseResolution(`${width}x${height}`);
      const nextAdvanced: advancedFilters = {
        resolution: {
          width: parsedWidth,
          height: parsedHeight,
          constraint: resolutionConstraint,
        },
      };
      const { filters: prev, setFilters } = useImagesStore.getState();
      setFilters({ ...prev, advancedFilters: nextAdvanced });
    },
  });

  useEffect(() => {
    form.reset({
      resolutionConstraint: filters.advancedFilters.resolution.constraint,
      width: String(filters.advancedFilters.resolution.width),
      height: String(filters.advancedFilters.resolution.height),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync modal fields when store resolution changes
  }, [
    filters.advancedFilters.resolution.constraint,
    filters.advancedFilters.resolution.width,
    filters.advancedFilters.resolution.height,
  ]);

  const neoFieldset = cn(
    "fieldset bg-base-200 p-4",
    "rounded-[var(--wp-radius-md)] border-[length:var(--wp-border-w)] border-[var(--wp-border-color)]",
  );

  const innerForm = (
    <form
      method="dialog"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <fieldset className={neoFieldset}>
        <legend className="fieldset-legend text-sm">Resolution</legend>

        <form.Field name="resolutionConstraint">
          {(field) => (
            <>
              {(
                [
                  ["all", "Show all resolutions"],
                  ["exact", "Exact resolution"],
                  ["lessThan", "Less than"],
                  ["moreThan", "Greater than"],
                ] as const
              ).map(([val, label]) => (
                <label key={val} className="label cursor-pointer justify-between">
                  <span className="text-sm">{label}</span>
                  <input
                    type="radio"
                    value={val}
                    checked={field.state.value === val}
                    onChange={() => field.handleChange(val as resolutionConstraints)}
                    className="radio radio-primary"
                  />
                </label>
              ))}
            </>
          )}
        </form.Field>

        <div className="mt-1 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="width" className="label text-sm font-medium">
              Width
            </label>
            <form.Field name="width">
              {(field) => (
                <input
                  type="number"
                  min={0}
                  step={1}
                  id="width"
                  value={Number(field.state.value) === 0 ? "" : field.state.value}
                  placeholder="Any"
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                  className="input input-bordered w-full"
                />
              )}
            </form.Field>
          </div>
          <div>
            <label htmlFor="height" className="label text-sm font-medium">
              Height
            </label>
            <form.Field name="height">
              {(field) => (
                <input
                  type="number"
                  id="height"
                  step={1}
                  min={0}
                  value={Number(field.state.value) === 0 ? "" : field.state.value}
                  placeholder="Any"
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                  className="input input-bordered w-full"
                />
              )}
            </form.Field>
          </div>
        </div>
      </fieldset>

      <div className="modal-action">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => containerRef.current?.close()}
        >
          Cancel
        </button>
        <button type="submit" className="btn btn-primary">
          Save
        </button>
      </div>
    </form>
  );

  return (
    <Modal id="AdvancedFiltersModal" ref={containerRef} title="Advanced filters">
      {innerForm}
    </Modal>
  );
};

export default AdvancedFiltersModal;
