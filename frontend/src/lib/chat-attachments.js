// Files in the support chat (SCRUM-236). The server decides what is accepted (docs/support-chat.md: PDF, PNG, JPEG, GIF, WebP,
// MP4 and WebM up to 10 MiB, MIME + extension + signature); the checks here only save an upload that would be refused, and
// the sentences are written here, never taken from the server.
import { ChatError } from "./chat-api.js";
import { parseMessage } from "./chat-state.js";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ACCEPT = ".pdf,.png,.jpg,.jpeg,.gif,.webp,.mp4,.webm";
const TYPES = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", mp4: "video/mp4", webm: "video/webm" };
const UPLOAD_TIMEOUT_MS = 120000;

function extensionOf(name) {
  const dot = typeof name === "string" ? name.lastIndexOf(".") : -1;
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** The reason a chosen file cannot be sent, or null when it can be tried. */
export function fileProblem(file) {
  if (!file || typeof file.name !== "string") return "Choose a file to attach.";
  const expected = TYPES[extensionOf(file.name)];
  if (!expected) return "This file type is not supported. Use PDF, PNG, JPEG, GIF, WebP, MP4 or WebM.";
  if (file.type && file.type !== expected) return "The file type does not match its name.";
  if (!Number.isFinite(file.size) || file.size < 1) return "This file is empty.";
  if (file.size > MAX_FILE_BYTES) return "That file is larger than 10 MB.";
  return null;
}

/** "1.5 MB", "320 KB" or "12 B". */
export function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} MB`;
}

/** What the file can be shown as: "image", "video", or "file" (PDF and anything else: download or open in a tab). */
export function attachmentKind(contentType) {
  if (typeof contentType !== "string") return "file";
  if (/^image\/(png|jpeg|gif|webp)$/.test(contentType)) return "image";
  if (/^video\/(mp4|webm)$/.test(contentType)) return "video";
  return "file";
}

/** The download address for an attachment, built from the two numbers; null when either is not a whole number. */
export function attachmentUrl(conversationId, attachmentId, { inline = false } = {}) {
  if (![conversationId, attachmentId].every(n => Number.isInteger(n) && n > 0)) return null;
  return `/api/chat/conversations/${conversationId}/attachments/${attachmentId}${inline ? "?inline=true" : ""}`;
}

/** What the customer reads when a send or an upload fails. */
export function uploadErrorMessage(error) {
  const status = typeof error === "number" ? error : error?.status;
  if (status === 413) return "That file is larger than 10 MB.";
  if (status === 415) return "This file type is not supported. Use PDF, PNG, JPEG, GIF, WebP, MP4 or WebM.";
  if (status === 429) return "Too many uploads. Wait a minute and try again.";
  if (status === 409) return "This conversation is closed. Start a new one to keep chatting.";
  if (status === 404) return "This conversation is no longer available.";
  if (status === 403) return "Support chat is not available for this account.";
  if (status === 400) return "The file or the text could not be sent. Check them and try again.";
  return "The file could not be uploaded. Try again.";
}

/**
 * Uploads one file (and optional text) as one chat message. XMLHttpRequest is used because fetch cannot report upload
 * progress. onProgress gets a whole percent. Returns the saved message; a failure is a ChatError with the HTTP status.
 * makeRequest is only replaced in tests.
 */
export function uploadAttachment(conversationId, file, text, csrfToken, { onProgress, signal, makeRequest = () => new XMLHttpRequest() } = {}) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    if (text) form.append("body", text);
    const request = makeRequest();
    request.open("POST", `/api/chat/conversations/${conversationId}/attachments`);
    request.setRequestHeader("X-CSRF-TOKEN", csrfToken);
    request.setRequestHeader("Accept", "application/json");
    request.timeout = UPLOAD_TIMEOUT_MS;
    request.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    request.onerror = () => reject(new ChatError("Network error."));
    request.ontimeout = () => reject(new ChatError("Upload timed out."));
    request.onabort = () => reject(new ChatError("Upload cancelled."));
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) return reject(new ChatError("Upload failed.", request.status));
      let body;
      try {
        body = JSON.parse(request.responseText);
      } catch {
        return reject(new ChatError("Invalid chat response."));
      }
      const message = parseMessage(body);
      return message ? resolve(message) : reject(new ChatError("Invalid chat response."));
    };
    signal?.addEventListener("abort", () => request.abort(), { once: true });
    request.send(form);
  });
}
