"use client";

import { useId, useState } from "react";
import { FileText, UploadCloud, X } from "lucide-react";
import { MAX_RESUME_BYTES, RESUME_EXTENSIONS } from "@/lib/talent-options";

/** Drag-and-drop CV picker. The parent owns the file and adds it to the FormData on submit. */
export default function ResumeField({
  file,
  onChange,
  onError,
  required = false,
}: {
  file: File | null;
  onChange: (file: File | null) => void;
  onError: (message: string | null) => void;
  required?: boolean;
}) {
  const id = useId();
  const [dragging, setDragging] = useState(false);

  const accept = (next?: File | null) => {
    if (!next) return;
    const ext = next.name.split(".").pop()?.toLowerCase() ?? "";
    if (!RESUME_EXTENSIONS.includes(ext)) return onError("Please choose a PDF, DOC or DOCX file.");
    if (next.size > MAX_RESUME_BYTES) return onError("That file is larger than 4MB. Please choose a smaller one.");
    onError(null);
    onChange(next);
  };

  return (
    <div>
      <span className="field-label" id={id}>
        CV / Resume {required ? "*" : <span className="font-normal text-ink-3">(optional)</span>}
      </span>
      {file ? (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-brand/30 bg-brand-soft p-4">
          <div className="flex min-w-0 items-center gap-3">
            <FileText className="h-6 w-6 shrink-0 text-brand-ink" aria-hidden />
            <div className="min-w-0 text-sm">
              <p className="truncate font-semibold text-ink">{file.name}</p>
              <p className="text-ink-3">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface hover:text-ink"
            aria-label="Remove CV"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            accept(e.dataTransfer.files?.[0]);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors focus-within:ring-4 focus-within:ring-brand/15 ${
            dragging ? "border-brand bg-brand-soft" : "border-line-strong bg-surface-2/50 hover:border-brand/60"
          }`}
        >
          <UploadCloud className="h-8 w-8 text-brand-ink" aria-hidden />
          <span className="mt-3 font-semibold text-ink">Drop the file here, or browse</span>
          <span className="mt-1 text-sm text-ink-3">PDF, DOC or DOCX, up to 4MB</span>
          <input
            type="file"
            data-resume-input=""
            aria-labelledby={id}
            accept=".pdf,.doc,.docx"
            onChange={(e) => {
              accept(e.target.files?.[0]);
              e.target.value = "";
            }}
            className="sr-only"
          />
        </label>
      )}
    </div>
  );
}
