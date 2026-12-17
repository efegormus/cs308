// Uploads one attachment to a support conversation (POST /api/chat/conversations/{id}/attachments, SCRUM-230).
// XMLHttpRequest, not fetch, because only it reports upload progress. The same-origin cookies authorize the request and the
// CSRF token goes in X-CSRF-TOKEN. Callers wrap it in withCsrfRetry (a 400 means the token is stale).
import { parseMessage } from "./support-chat.js";

export class UploadError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "UploadError";
    this.status = status;
  }
}

const NOTES = {
  400: "The file or message was not accepted.",
  401: "Your session ended. Log in again.",
  403: "Your account cannot send files here.",
  404: "This conversation is no longer available to you.",
  409: "This conversation is closed.",
  413: "Files must be 10 MiB or smaller.",
  415: "Send a PDF, PNG, JPEG, GIF, WebP, MP4 or WebM file.",
  429: "Too many uploads. Wait a minute and try again."
};
export const uploadErrorNote = status => NOTES[status] ?? "The upload failed. Check your connection and try again.";

/** Resolves with the stored message (also broadcast to the room), rejects with UploadError. */
export function uploadAttachment(conversationId, file, body, csrfToken, { signal, onProgress, createRequest = () => new XMLHttpRequest() } = {}) {
  return new Promise((resolve, reject) => {
    const request = createRequest();
    request.open("POST", `/api/chat/conversations/${conversationId}/attachments`);
    request.setRequestHeader("X-CSRF-TOKEN", csrfToken);
    request.setRequestHeader("Accept", "application/json");
    request.withCredentials = true;
    request.upload.onprogress = event => {
      if (event.lengthComputable && typeof onProgress === "function") onProgress(Math.min(1, event.loaded / event.total));
    };
    request.onerror = () => reject(new UploadError(uploadErrorNote(undefined)));
    request.onabort = () => reject(new UploadError("Upload cancelled.", 0));
    request.onload = () => {
      if (request.status !== 201) return reject(new UploadError(uploadErrorNote(request.status), request.status));
      let message = null;
      try { message = parseMessage(JSON.parse(request.responseText)); } catch { /* handled below */ }
      if (message) resolve(message);
      else reject(new UploadError("The server's answer was not understood.", request.status));
    };
    signal?.addEventListener("abort", () => request.abort(), { once: true });
    const form = new FormData();
    form.append("file", file);
    if (body) form.append("body", body);
    request.send(form);
  });
}
