'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { isVideoUrl } from '@/lib/media';
import { VideoPrepare } from '@/components/admin/VideoPrepare';
import { ImagePrepare } from '@/components/admin/ImagePrepare';

const inputCls =
  'w-full rounded-xl border border-line bg-white px-4 py-2.5 text-ink shadow-sm transition-colors placeholder:text-ink-muted focus:border-maroon-500 focus:outline-none focus:ring-2 focus:ring-maroon-500/20';

/**
 * Largest file an admin may upload. Files are stored in the school's own
 * database (in 8 MB pieces), so this is our own limit, not a media host's.
 * Visitors on public forms are held to 20 MB by the server.
 */
const MAX_UPLOAD_BYTES = 300 * 1024 * 1024;

type Json = Record<string, unknown>;

function authHeader(): Record<string, string> {
  const t = typeof window !== 'undefined' ? sessionStorage.getItem('cps_token') : null;
  return t ? { Authorization: `Bearer ${t}` } : {};
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/**
 * Sends via XMLHttpRequest rather than fetch: fetch cannot report upload
 * progress, and a 300 MB video with no feedback looks like a frozen page.
 */
function xhrSend(
  method: 'POST' | 'PUT',
  url: string,
  body: Blob | string,
  headers: Record<string, string>,
  onProgress?: (loadedBytes: number) => void,
): Promise<Json> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded);
    };
    xhr.onload = () => {
      let data: Json = {};
      try { data = JSON.parse(xhr.responseText) as Json; } catch { /* not JSON (e.g. a proxy error page) */ }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
        return;
      }
      const message = typeof data.message === 'string'
        ? data.message
        : Array.isArray(data.message) ? String(data.message[0]) : `Upload failed (HTTP ${xhr.status}).`;
      const err = new Error(message) as Error & { status?: number };
      err.status = xhr.status;
      reject(err);
    };
    xhr.onerror = () => reject(new Error('Network error during upload. Check your connection and try again.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));
    xhr.send(body);
  });
}

/**
 * Uploads a file to the school's database and returns its public URL, or throws.
 * `onProgress` receives a 0-1 fraction of the bytes sent.
 *
 * The file goes up in pieces: start an upload, send each piece, then complete.
 * A piece that fails on a bad connection is sent again (up to 3 times) instead
 * of losing the whole upload. Works for admins and for visitors on public forms.
 */
export async function uploadFile(file: File, onProgress?: (fraction: number) => void): Promise<string> {
  const json = { ...authHeader(), 'Content-Type': 'application/json' };
  const started = await xhrSend('POST', '/api/files/uploads', JSON.stringify({
    fileName: file.name || 'file',
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
  }), json);
  const id = started.id as string;
  const chunkSize = started.chunkSize as number;
  const pieces = started.chunks as number;

  for (let i = 0; i < pieces; i++) {
    const start = i * chunkSize;
    const blob = file.slice(start, Math.min(start + chunkSize, file.size));
    for (let attempt = 1; ; attempt++) {
      try {
        await xhrSend('PUT', `/api/files/uploads/${id}/${i}`, blob,
          { ...authHeader(), 'Content-Type': 'application/octet-stream' },
          (loaded) => onProgress?.((start + loaded) / file.size));
        break;
      } catch (e) {
        const status = (e as { status?: number }).status ?? 0;
        // A refusal (4xx) will not change on a retry; a dropped connection or a 5xx may.
        if (attempt >= 3 || (status >= 400 && status < 500)) throw e;
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
  }

  const done = await xhrSend('POST', `/api/files/uploads/${id}/complete`, '{}', json);
  onProgress?.(1);
  const url = done.url as string | undefined;
  if (!url) throw new Error('The upload finished but no link came back. Please try again.');
  return url;
}

/**
 * Upload a file and/or paste a URL. Both populate the same value, so it works
 * whether or not a storage provider is configured.
 */
export function FileUpload({
  label,
  value,
  onChange,
  accept = 'image/*',
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  accept?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [pending, setPending] = useState<{ name: string; size: number } | null>(null);
  const [oversize, setOversize] = useState<File | null>(null);
  const [error, setError] = useState('');
  // Kept so "Crop and edit" works on the file itself. Editing an uploaded URL is
  // possible too, but only while the host allows it to be read back into a canvas.
  const [picked, setPicked] = useState<File | null>(null);
  const [editing, setEditing] = useState<{ source: File | string; reason?: string; maxBytes?: number } | null>(null);
  const [trimming, setTrimming] = useState(false);

  async function upload(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      // A video can be trimmed and re-encoded here rather than sent away to be
      // compressed elsewhere; anything else can only be replaced by a smaller file.
      if (file.type.startsWith('video/')) {
        setError('');
        setOversize(file);
        return;
      }
      if (file.type.startsWith('image/')) {
        // A picture can be cropped and re-saved here until it fits.
        setError('');
        setEditing({
          source: file,
          maxBytes: MAX_UPLOAD_BYTES,
          reason: `This picture is ${formatBytes(file.size)}, and the most we can upload is ${formatBytes(MAX_UPLOAD_BYTES)}. Crop it here and it will be saved small enough.`,
        });
        return;
      }
      setError(
        `This file is ${formatBytes(file.size)}. The largest we can upload is ` +
          `${formatBytes(MAX_UPLOAD_BYTES)}, so please compress it and try again, or host it ` +
          `elsewhere and paste the link below.`,
      );
      return;
    }
    setOversize(null);
    setBusy(true);
    setError('');
    setPct(0);
    setPending({ name: file.name, size: file.size });
    try {
      onChange(await uploadFile(file, (f) => setPct(Math.round(f * 100))));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
    setPending(null);
  }

  const isVideo = value ? isVideoUrl(value) : false;
  const isImage = !!value && !isVideo && (accept.startsWith('image') || /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i.test(value));
  // Animated and vector files come out of a canvas as a single flat frame, so they
  // are left alone; everything else can be cropped.
  const editableUrl = isImage && !/\.(gif|svg)(\?|#|$)/i.test(value);
  const pickedImage = !!picked && picked.type.startsWith('image/') && !/gif|svg/.test(picked.type);
  const canEdit = !busy && (pickedImage || editableUrl);
  // Trimming reads the file itself, so it is offered for the video just chosen.
  const canTrim = !busy && !!picked && picked.type.startsWith('video/');

  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-ink">{label}</label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-full border border-maroon-700/30 px-3.5 py-2 text-sm font-medium text-maroon-800 hover:bg-maroon-50 disabled:opacity-50"
        >
          <Icon name="download" size={16} className="rotate-180" /> {busy ? `Uploading… ${pct}%` : 'Upload'}
        </button>
        {canEdit ? (
          <button
            type="button"
            onClick={() => setEditing({ source: pickedImage && picked ? picked : value })}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-sm font-medium text-ink-soft transition-colors hover:bg-maroon-50 hover:text-maroon-800"
          >
            <Icon name="edit" size={16} /> Crop and edit
          </button>
        ) : null}
        {canTrim ? (
          <button
            type="button"
            onClick={() => { setTrimming(true); setOversize(picked); }}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-sm font-medium text-ink-soft transition-colors hover:bg-maroon-50 hover:text-maroon-800"
          >
            <Icon name="video" size={16} /> Trim video
          </button>
        ) : null}
        {pending ? (
          <span className="min-w-0 truncate text-xs text-ink-muted">
            {pending.name} · {formatBytes(pending.size)}
          </span>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) { setPicked(f); void upload(f); }
            e.target.value = '';
          }}
        />
      </div>

      {busy ? (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-maroon-700 transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}

      <input
        type="url"
        value={value}
        placeholder="…or paste a URL"
        onChange={(e) => onChange(e.target.value)}
        className={`${inputCls} mt-2`}
      />
      {error ? <p className="mt-1.5 text-xs leading-relaxed text-maroon-600">{error}</p> : null}

      {oversize ? (
        <VideoPrepare
          file={oversize}
          maxBytes={MAX_UPLOAD_BYTES}
          voluntary={trimming}
          onCancel={() => { setOversize(null); setTrimming(false); }}
          onReady={(prepared) => { setOversize(null); setTrimming(false); setPicked(prepared); void upload(prepared); }}
        />
      ) : null}

      {editing ? (
        <ImagePrepare
          source={editing.source}
          maxBytes={editing.maxBytes}
          reason={editing.reason}
          onCancel={() => setEditing(null)}
          onReady={(edited) => { setEditing(null); setPicked(edited); void upload(edited); }}
        />
      ) : null}

      {/* Show the actual file, not just its address. A URL alone gives no way to
          tell whether an upload replaced what was there before. */}
      {value && !busy ? (
        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-paper-dark/30">
          {isVideo ? (
            <video
              key={value}
              src={value}
              controls
              muted
              playsInline
              preload="metadata"
              className="block max-h-64 w-full bg-black object-contain"
            />
          ) : isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="block max-h-64 w-full object-contain" />
          ) : (
            <a
              href={value}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2.5 px-4 py-3 text-sm font-medium text-maroon-700 hover:bg-maroon-50"
            >
              <Icon name="download" size={16} />
              Open uploaded file
            </a>
          )}
          <p className="truncate border-t border-line px-3 py-1.5 text-[0.7rem] text-ink-muted">{value}</p>
        </div>
      ) : null}
    </div>
  );
}
