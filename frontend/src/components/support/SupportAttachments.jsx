// The files of one message (SCRUM-237). Links are built from ids only; every request is authorized by the server again.
// Images and videos get an inline preview from the same private endpoint; everything else is a download link.
import { attachmentKind, attachmentUrl, formatFileSize } from "../../lib/support-chat.js";

export default function SupportAttachments({ conversationId, attachments }) {
  if (attachments.length === 0) return null;
  return <ul className="support-files">
    {attachments.map(file => {
      const kind = attachmentKind(file.contentType);
      const inline = attachmentUrl(conversationId, file.id, { inline: true });
      return <li key={file.id} className="support-file">
        {kind === "image" && <img src={inline} alt={`Preview of ${file.fileName}`} loading="lazy" className="support-file-preview" />}
        {kind === "video" && <video src={inline} controls preload="metadata" className="support-file-preview"
          aria-label={`Video ${file.fileName}`} />}
        <div className="support-file-line">
          <span className="support-file-name">{file.fileName}</span>
          <span className="support-meta">{formatFileSize(file.size)}</span>
          {/* rel keeps the opener away from a page that is not ours; the server sends a sandboxing CSP as well. */}
          <a href={attachmentUrl(conversationId, file.id, { inline: true })} target="_blank" rel="noopener noreferrer"
            aria-label={`Open ${file.fileName} in a new tab`}>Open</a>
          <a href={attachmentUrl(conversationId, file.id)} download aria-label={`Download ${file.fileName}`}>Download</a>
        </div>
      </li>;
    })}
  </ul>;
}
