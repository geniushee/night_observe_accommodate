import React from "react";

function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches [label](url) or **bold**
  const pattern = /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[2] && match[3]) {
      const href = match[3];
      if (isSafeExternalUrl(href)) {
        nodes.push(
          <a
            key={`lnk-${keyIdx++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#67d7f7] underline underline-offset-2 hover:text-[#8de5fc] break-all"
          >
            {match[2]}
          </a>
        );
      } else {
        nodes.push(match[0]);
      }
    } else if (match[4]) {
      nodes.push(
        <strong key={`bld-${keyIdx++}`} className="font-semibold text-white">
          {match[4]}
        </strong>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

/**
 * 마크다운 기본 문법(제목, 굵게, 목록, 구분선, http/https 링크)을 안전하게 JSX로 렌더링합니다.
 */
export function renderSimpleMarkdown(content: string): React.ReactNode {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let keyIdx = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyIdx++}`} className="list-disc pl-5 space-y-1 text-xs md:text-sm text-slate-300">
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInline(item)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (/^[-*]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*]\s+/, ""));
      continue;
    }

    flushList();

    if (!trimmed) {
      continue;
    }

    if (trimmed === "---" || trimmed === "***") {
      blocks.push(<hr key={`hr-${keyIdx++}`} className="border-white/[0.08] my-2" />);
      continue;
    }

    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h4 key={`h4-${keyIdx++}`} className="text-sm font-bold text-white pt-1">
          {renderInline(trimmed.slice(4))}
        </h4>
      );
      continue;
    }

    if (trimmed.startsWith("## ") || trimmed.startsWith("# ")) {
      const text = trimmed.replace(/^#{1,2}\s+/, "");
      blocks.push(
        <h3 key={`h3-${keyIdx++}`} className="text-sm md:text-base font-bold text-white pt-1">
          {renderInline(text)}
        </h3>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${keyIdx++}`} className="text-xs md:text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
        {renderInline(line)}
      </p>
    );
  }

  flushList();

  return <div className="space-y-2">{blocks}</div>;
}
