import { useEffect, useState } from 'react';
import { AlertCircle, FileText, X, ZoomIn, ZoomOut } from 'lucide-react';
import apiClient, { getApiErrorMessage } from '../api/client';

export interface ViewableDocument {
  documentId: string;
  filename: string;
  subtitle?: string;
}

interface DocumentPreviewPayload {
  document_id: string;
  filename: string;
  format: 'images' | 'text';
  page_count?: number;
  pages?: string[];
  text?: string;
}

/**
 * Strictly read-only document modal that renders PDF pages as static PNG images
 * (or read-only text), avoiding browser PDF annotation/editing toolbars.
 */
export function DocumentViewerModal({
  document: doc,
  onClose,
}: {
  document: ViewableDocument | null;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<DocumentPreviewPayload | null>(null);
  const [errorState, setErrorState] = useState<{ documentId: string; message: string } | null>(null);
  const [zoom, setZoom] = useState(100);
  const activeError = doc && errorState?.documentId === doc.documentId ? errorState.message : null;
  const loading = Boolean(doc && !activeError && preview?.document_id !== doc.documentId);

  useEffect(() => {
    if (!doc) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [doc, onClose]);

  useEffect(() => {
    const documentId = doc?.documentId;
    if (!documentId) return;

    let cancelled = false;
    apiClient
      .get<DocumentPreviewPayload>(`/documents/${encodeURIComponent(documentId)}/preview`)
      .then((res) => {
        if (!cancelled) {
          setPreview(res.data);
          setErrorState(null);
          setZoom(100);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPreview(null);
          setErrorState({
            documentId,
            message: getApiErrorMessage(err, 'Unable to load document preview.'),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [doc?.documentId]);

  if (!doc) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-5xl w-full h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <FileText size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm truncate text-white">{doc.filename}</h3>
                {/* <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-300 shrink-0">
                  <Lock size={10} /> Read-only
                </span> */}
              </div>
              {doc.subtitle && (
                <p className="text-[11px] text-slate-400 truncate">{doc.subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {preview?.format === 'images' && (
              <>
                {preview.page_count && (
                  <span className="text-[11px] text-slate-300 font-medium mr-1">
                    {preview.page_count} {preview.page_count === 1 ? 'page' : 'pages'}
                  </span>
                )}
                <div className="inline-flex items-center bg-slate-800 border border-slate-700 rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(60, z - 20))}
                    disabled={zoom <= 60}
                    className="p-1.5 hover:bg-slate-700 text-slate-300 disabled:opacity-40 cursor-pointer"
                    title="Zoom out"
                  >
                    <ZoomOut size={14} />
                  </button>
                  <span className="px-2 text-[11px] font-mono text-slate-200 select-none">{zoom}%</span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(160, z + 20))}
                    disabled={zoom >= 160}
                    className="p-1.5 hover:bg-slate-700 text-slate-300 disabled:opacity-40 cursor-pointer"
                    title="Zoom in"
                  >
                    <ZoomIn size={14} />
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Close (Esc)"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 overflow-auto p-6">
          {loading ? <></> : activeError ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8">
              <AlertCircle size={28} className="text-rose-500 mb-2" />
              <p className="text-sm font-semibold text-slate-800">Unable to Display File</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md">{activeError}</p>
            </div>
          ) : preview?.format === 'images' && preview.pages && preview.pages.length > 0 ? (
            <div className="flex flex-col items-center gap-5 min-w-fit">
              {preview.pages.map((src, idx) => (
                <div
                  key={idx}
                  style={{ width: `${Math.round(760 * (zoom / 100))}px` }}
                  className="bg-white rounded-lg shadow-md border border-slate-200 overflow-hidden transition-[width] duration-150 shrink-0"
                >
                  <img
                    src={src}
                    alt={`${doc.filename} page ${idx + 1}`}
                    draggable={false}
                    className="w-full h-auto block select-none pointer-events-none"
                  />
                </div>
              ))}
            </div>
          ) : preview?.format === 'text' ? (
            <div className="max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 shadow-xs p-6">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800 select-none">
                {preview.text || 'Empty document.'}
              </pre>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              No preview content available.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
