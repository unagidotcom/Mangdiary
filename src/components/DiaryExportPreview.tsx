import { ChevronLeft, ChevronRight, Download, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { longDate } from "../lib/date";
import { layoutDiaryExport, renderDiaryImage } from "../lib/diaryExport";
import type { JournalEntry } from "../types";

export function DiaryExportPreview({ entry, title }: { entry: JournalEntry; title: string }) {
  const [layout, setLayout] = useState<string[][]>();
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState<{ index: number; file: File; url: string }>();
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const count = layout?.length ?? 0;
  const ready = preview?.index === index ? preview : null;

  useEffect(() => {
    try {
      setLayout(layoutDiaryExport(entry.content));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not prepare the diary preview.");
    }
  }, [entry.content, attempt]);

  useEffect(() => {
    const lines = layout?.[index];
    if (!lines) return;
    let active = true;
    let objectUrl: string | undefined;
    setPreview(undefined);

    void renderDiaryImage({
      title,
      displayDate: longDate(entry.entry_date),
      entryDate: entry.entry_date,
      entryIndex: entry.entry_index,
      lines,
      page: index + 1,
      pageCount: layout.length,
    }).then((file) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(file);
      setPreview({ index, file, url: objectUrl });
    }).catch(() => {
      if (active) setError("Could not create this diary image. Try again.");
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, entry.entry_date, entry.entry_index, index, layout, title]);

  const files = ready ? [ready.file] : [];
  const canShareFile = Boolean(ready && typeof navigator.share === "function" && navigator.canShare?.({ files }));

  async function sharePage() {
    if (!canShareFile || sharing) return;
    setSharing(true);
    setError("");
    try {
      // Share the prepared file directly from the tap so mobile browsers retain user activation.
      await navigator.share({ files, title });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setError("Could not share this image. You can still download it.");
      }
    } finally {
      setSharing(false);
    }
  }

  function changePage(next: number) {
    setError("");
    setIndex(next);
  }

  return (
    <>
      <div className="archive-export-body" aria-busy={!ready && !error}>
        <div className="archive-export-image">
          {ready ? <img src={ready.url} alt={`Diary image, page ${index + 1} of ${count}`} /> : (
            <span role="status">{error ? "Preview unavailable" : "Preparing image..."}</span>
          )}
        </div>
      </div>
      {count > 1 ? (
        <div className="archive-export-pages" role="group" aria-label="Image pages">
          <button type="button" aria-label="Previous page" title="Previous page" onClick={() => changePage(index - 1)}
            disabled={index === 0 || sharing}><ChevronLeft size={18} /></button>
          <output aria-live="polite">Page {index + 1} of {count}</output>
          <button type="button" aria-label="Next page" title="Next page" onClick={() => changePage(index + 1)}
            disabled={index + 1 === count || sharing}><ChevronRight size={18} /></button>
        </div>
      ) : null}
      <div className="archive-reader-actions">
        {error ? <p className="archive-share-error" role="alert">{error}</p> : null}
        {ready ? (
          <a className={canShareFile ? "archive-export-download" : "archive-share-button"} href={ready.url}
            download={ready.file.name} aria-label={count > 1 ? "Download page" : "Download image"}>
            <Download size={16} /> Download
          </a>
        ) : null}
        {canShareFile ? (
          <button className="archive-share-button" type="button" onClick={() => void sharePage()} disabled={sharing}>
            <Share2 size={16} /> {sharing ? "Sharing..." : count > 1 ? "Share page" : "Share image"}
          </button>
        ) : null}
        {error && !ready ? (
          <button className="archive-share-button" type="button" onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}>Try again</button>
        ) : null}
      </div>
    </>
  );
}
