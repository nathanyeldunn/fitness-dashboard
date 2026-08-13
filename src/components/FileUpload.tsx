import { useRef, useState } from "react";
import { parseWorkbookFile, type ParsedWorkbook } from "../lib/parser/parseFile";

interface Props {
  onParsed: (result: ParsedWorkbook) => void;
}

export function FileUpload({ onParsed }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(file: File) {
    setError(null);
    setBusy(true);
    try {
      const result = await parseWorkbookFile(file);
      onParsed(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that file — is it a valid .xlsx?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="upload-panel">
      <h1>Upload a workout spreadsheet</h1>
      <p className="muted">Upload an .xlsx plan.</p>
      <div
        className="dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          if (file) void handleFile(file);
        }}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? "Parsing…" : "Drop an .xlsx file here, or click to choose one"}
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
