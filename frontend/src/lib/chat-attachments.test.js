import assert from "node:assert/strict";
import test from "node:test";
import { ChatError } from "./chat-api.js";
import { ACCEPT, MAX_FILE_BYTES, attachmentKind, attachmentUrl, fileProblem, formatSize, uploadAttachment, uploadErrorMessage } from "./chat-attachments.js";

const file = (name, size = 1000, type = "") => ({ name, size, type });

test("the file picker and the checks agree on the supported types", () => {
  for (const name of ["a.pdf", "a.png", "a.jpg", "a.jpeg", "a.gif", "a.webp", "a.mp4", "a.webm", "A.PDF"]) assert.equal(fileProblem(file(name)), null, name);
  for (const ext of ACCEPT.split(",")) assert.equal(fileProblem(file(`x${ext}`)), null, ext);
});

test("types that are not supported are refused by name, even with a friendly MIME type", () => {
  for (const name of ["a.svg", "a.html", "a.exe", "a", "a.pdf.exe", ".pdf.js"]) assert.match(fileProblem(file(name, 10, "application/pdf")) ?? "", /not supported|does not match/, name);
});

test("a MIME type that does not match the extension is refused, an empty one is left to the server", () => {
  assert.match(fileProblem(file("a.pdf", 10, "image/png")), /does not match/);
  assert.equal(fileProblem(file("a.jpg", 10, "image/jpeg")), null);
  assert.equal(fileProblem(file("a.jpg", 10, "")), null);
});

test("empty and oversized files are refused; exactly 10 MiB is accepted", () => {
  assert.match(fileProblem(file("a.pdf", 0)), /empty/);
  assert.match(fileProblem(file("a.pdf", MAX_FILE_BYTES + 1)), /larger than 10 MB/);
  assert.equal(fileProblem(file("a.pdf", MAX_FILE_BYTES)), null);
  assert.match(fileProblem(null), /Choose a file/);
});

test("sizes are written short", () => {
  assert.equal(formatSize(12), "12 B");
  assert.equal(formatSize(2048), "2 KB");
  assert.equal(formatSize(1.5 * 1024 * 1024), "1.5 MB");
  assert.equal(formatSize(10 * 1024 * 1024), "10 MB");
  assert.equal(formatSize(-1), "");
});

test("an attachment is shown as an image, a video or a plain file", () => {
  assert.equal(attachmentKind("image/png"), "image");
  assert.equal(attachmentKind("image/svg+xml"), "file");
  assert.equal(attachmentKind("video/webm"), "video");
  assert.equal(attachmentKind("application/pdf"), "file");
  assert.equal(attachmentKind(undefined), "file");
});

test("the download address is built from two whole numbers only", () => {
  assert.equal(attachmentUrl(5, 7), "/api/chat/conversations/5/attachments/7");
  assert.equal(attachmentUrl(5, 7, { inline: true }), "/api/chat/conversations/5/attachments/7?inline=true");
  for (const bad of [[null, 7], [5, "7"], [5, "../x"], [0, 1], [5, 1.5]]) assert.equal(attachmentUrl(...bad), null);
});

test("upload errors are written here for every status the server documents", () => {
  assert.match(uploadErrorMessage({ status: 413 }), /larger than 10 MB/);
  assert.match(uploadErrorMessage(415), /not supported/);
  assert.match(uploadErrorMessage(429), /Too many uploads/);
  assert.match(uploadErrorMessage(409), /closed/);
  assert.match(uploadErrorMessage(404), /no longer available/);
  assert.match(uploadErrorMessage(400), /could not be sent/);
  assert.equal(uploadErrorMessage(new Error("<script>")), "The file could not be uploaded. Try again.");
});

function fakeRequest() {
  const request = {
    headers: {}, upload: {}, sent: null, aborted: false,
    open(method, url) { request.method = method; request.url = url; },
    setRequestHeader(name, value) { request.headers[name] = value; },
    send(form) { request.sent = form; },
    abort() { request.aborted = true; request.onabort?.(); }
  };
  return request;
}

test("an upload posts the file and the text with the CSRF token, reports progress and returns the saved message", async () => {
  const request = fakeRequest();
  const progress = [];
  const done = uploadAttachment(5, new Blob(["x"]), "see this", "tok", { makeRequest: () => request, onProgress: p => progress.push(p) });
  assert.equal(request.method, "POST");
  assert.equal(request.url, "/api/chat/conversations/5/attachments");
  assert.equal(request.headers["X-CSRF-TOKEN"], "tok");
  assert.ok(request.sent.has("file"));
  assert.equal(request.sent.get("body"), "see this");
  request.upload.onprogress({ lengthComputable: true, loaded: 50, total: 200 });
  request.upload.onprogress({ lengthComputable: false, loaded: 1, total: 0 });
  request.upload.onprogress({ lengthComputable: true, loaded: 200, total: 200 });
  request.status = 201;
  request.responseText = JSON.stringify({ id: 9, sender: "Guest", body: "see this", sentAt: "t", attachments: [{ id: 4, fileName: "a.pdf", contentType: "application/pdf", size: 1 }] });
  request.onload();
  const message = await done;
  assert.deepEqual(progress, [25, 100]);
  assert.equal(message.attachments[0].fileName, "a.pdf");
});

test("text is left out of the form when there is none", () => {
  const request = fakeRequest();
  uploadAttachment(5, new Blob(["x"]), "", "tok", { makeRequest: () => request }).catch(() => {});
  assert.equal(request.sent.has("body"), false);
});

test("an upload fails with the HTTP status, and a bad reply, a network error, a timeout and a cancel are errors too", async () => {
  const failing = async (setup, check) => {
    const request = fakeRequest();
    const done = uploadAttachment(5, new Blob(["x"]), "", "tok", { makeRequest: () => request });
    setup(request);
    await assert.rejects(done, check);
  };
  await failing(r => { r.status = 413; r.onload(); }, e => e instanceof ChatError && e.status === 413);
  await failing(r => { r.status = 201; r.responseText = "not json"; r.onload(); }, e => e instanceof ChatError && e.status === undefined);
  await failing(r => { r.status = 201; r.responseText = "{}"; r.onload(); }, ChatError);
  await failing(r => r.onerror(), ChatError);
  await failing(r => r.ontimeout(), ChatError);
});

test("an abort signal cancels the request", async () => {
  const request = fakeRequest();
  const controller = new AbortController();
  const done = uploadAttachment(5, new Blob(["x"]), "", "tok", { makeRequest: () => request, signal: controller.signal });
  controller.abort();
  await assert.rejects(done, ChatError);
  assert.equal(request.aborted, true);
});
