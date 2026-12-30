import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { linkedDocument } from "@/lib/documents";

/**
 * Markdown someone wrote or uploaded. HTML inside it is shown as text, never run, and pictures aren't
 * loaded (they would call other sites). `from` and `files` (path → document id) make links between uploaded files work.
 */
export function Markdown({ children, from = "", files = {} }: { children: string; from?: string; files?: Record<string, string> }) {
  return (
    <div className="prose-atlas">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href = "", children }) {
            if (/^(https?:|mailto:)/i.test(href)) return <a href={href} target="_blank" rel="noopener noreferrer" className="link">{children}</a>;
            const id = linkedDocument(from, href, files);
            return id ? <Link href={`/documents/${id}`} className="link">{children}</Link> : <span>{children}</span>;
          },
          img: ({ alt }) => <span className="text-faint">[Picture{alt ? `: ${alt}` : ""}]</span>,
          table: ({ children }) => <div className="overflow-x-auto"><table>{children}</table></div>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
