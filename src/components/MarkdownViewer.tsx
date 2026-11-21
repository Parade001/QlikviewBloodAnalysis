import { Fragment, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, ListTree } from 'lucide-react';
import type { DeliverableMeta } from '../utils/migrationData';
import { extractMarkdownHeadings, slugifyHeading } from '../utils/docSearch';
import { resolveDeliverableIdFromHref } from '../utils/docLoader';
import { MermaidDiagram } from './MermaidDiagram';

interface MarkdownViewerProps {
  meta: DeliverableMeta;
  content: string;
  onNavigateDoc: (docId: string) => void;
}

function getNodeText(children: ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(getNodeText).join('');
  }
  if (children && typeof children === 'object' && 'props' in children) {
    const props = (children as { props?: { children?: ReactNode } }).props;
    return getNodeText(props?.children);
  }
  return '';
}

function renderBreakableChildren(children: ReactNode): ReactNode {
  if (typeof children === 'string') {
    if (!/<br\s*\/?>/i.test(children)) {
      return children;
    }
    const parts = children.split(/<br\s*\/?>/i);
    return parts.map((part, idx) => (
      <Fragment key={idx}>
        {part}
        {idx < parts.length - 1 && <br />}
      </Fragment>
    ));
  }
  if (Array.isArray(children)) {
    return children.map((child, idx) => (
      <Fragment key={idx}>{renderBreakableChildren(child)}</Fragment>
    ));
  }
  return children;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const labelMap: Record<string, string> = {
    sql: 'SAP HANA SQLScript',
    python: 'Python (hdbcli) ETL',
    qlik: 'QlikView Script',
    text: '结构目录',
  };

  const displayLang = labelMap[language.toLowerCase()] || (language ? language.toUpperCase() : 'CODE');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback unavailable
    }
  };

  return (
    <div className="my-4 rounded-lg border border-slate-200 overflow-hidden bg-slate-950">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2 text-xs text-slate-300">
        <span className="font-mono font-medium">{displayLang}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? '已复制' : language.toLowerCase() === 'sql' ? '复制 SQL' : '复制代码'}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-[13px] leading-relaxed text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MarkdownViewer({ meta, content, onNavigateDoc }: MarkdownViewerProps) {
  const headings = useMemo(() => extractMarkdownHeadings(content), [content]);

  return (
    <div className="flex items-start gap-8">
      {/* Main Document Column */}
      <article className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-7 py-7 lg:px-10 lg:py-9">
        <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-medium text-blue-700">{meta.roleLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-slate-600">{meta.filePath}</span>
          {meta.diagramCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>含 {meta.diagramCount} 张可缩放矢量图</span>
            </>
          )}
        </div>

        <div className="doc-markdown">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              h2({ children }) {
                const text = getNodeText(children);
                const id = slugifyHeading(text);
                return <h2 id={id}>{children}</h2>;
              },
              h3({ children }) {
                const text = getNodeText(children);
                const id = slugifyHeading(text);
                return <h3 id={id}>{children}</h3>;
              },
              table({ children }) {
                return (
                  <div className="my-4 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="!my-0">{children}</table>
                  </div>
                );
              },
              td({ children }) {
                return <td>{renderBreakableChildren(children)}</td>;
              },
              th({ children }) {
                return <th>{renderBreakableChildren(children)}</th>;
              },
              a({ href, children }) {
                if (href && href.endsWith('.md')) {
                  const targetId = resolveDeliverableIdFromHref(href);
                  if (targetId) {
                    return (
                      <button
                        type="button"
                        onClick={() => onNavigateDoc(targetId)}
                        className="text-blue-700 underline underline-offset-3 hover:text-blue-900 font-medium text-left"
                      >
                        {children}
                      </button>
                    );
                  }
                }
                return (
                  <a href={href} target="_blank" rel="noreferrer">
                    {children}
                  </a>
                );
              },
              pre({ children }) {
                return <>{children}</>;
              },
              code({ className, children }) {
                const match = /language-(\w+)/.exec(className || '');
                const raw = String(children).replace(/\n$/, '');
                const isBlock = Boolean(match) || raw.includes('\n');

                if (!isBlock) {
                  return <code className={className}>{children}</code>;
                }

                const lang = match ? match[1] : '';
                if (lang.toLowerCase() === 'mermaid') {
                  return <MermaidDiagram chart={raw} />;
                }

                return <CodeBlock language={lang} code={raw} />;
              },
            }}
          >
            {content}
          </ReactMarkdown>
        </div>
      </article>

      {/* Right Sticky Outline TOC */}
      {headings.length > 0 && (
        <aside className="hidden xl:block w-60 shrink-0 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 mb-3">
            <ListTree className="h-3.5 w-3.5 text-slate-500" />
            <span>本页目录</span>
          </div>
          <nav aria-label="文档章节目录" className="space-y-1 border-t border-slate-200 pt-3">
            {headings.map((h, idx) => (
              <a
                key={`${h.id}-${idx}`}
                href={`#${h.id}`}
                className={`block truncate py-1 text-xs transition-colors hover:text-blue-700 ${
                  h.level === 3 ? 'pl-3 text-slate-500' : 'font-medium text-slate-700'
                }`}
                title={h.text}
              >
                {h.text}
              </a>
            ))}
          </nav>
        </aside>
      )}
    </div>
  );
}
