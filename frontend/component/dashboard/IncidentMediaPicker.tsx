import type { ChangeEvent, Ref } from "react";

type IncidentMediaPickerProps = {
  file: File | null;
  inputRef: Ref<HTMLInputElement>;
  onFileChange(file: File | null): void;
};

export default function IncidentMediaPicker({ file, inputRef, onFileChange }: IncidentMediaPickerProps) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onFileChange(event.currentTarget.files?.[0] ?? null);
  }

  return (
    <section className="incident-media-section" aria-label="Add incident media">
      <div className="incident-media-heading">
        <div>
          <h3>Add a photo or voice note</h3>
          <p>Share a visual or audio update with the Event Manager.</p>
        </div>
        <span>OPTIONAL</span>
      </div>
      <label className={`incident-media-picker${file ? " has-file" : ""}`}>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,audio/*"
          aria-label="Choose a photo or voice note"
          onChange={handleChange}
        />
        <span className="incident-media-plus" aria-hidden="true">+</span>
        <span className="incident-media-copy">
          <strong>{file?.name ?? "Add photo or voice note"}</strong>
          <small>{file ? "Ready to attach to this incident" : "Choose an image or audio file"}</small>
        </span>
      </label>
    </section>
  );
}
