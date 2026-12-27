import React from 'react';

interface Props {
  content: string;
  className?: string;
}

function renderInline(text: string): React.ReactNode[] {
  // Tách token theo **in đậm**, `code`, và *in nghiêng*
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/25 text-sky-300 font-mono-num text-[0.9em]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-sky-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const RichMarkdown: React.FC<Props> = ({ content, className = '' }) => {
  if (!content) return null;
  const lines = content.split(/\r?\n/);

  return (
    <div className={`space-y-1.5 ${className}`}>
      {lines.map((rawLine, i) => {
        const line = rawLine.trim();
        if (!line) return <div key={i} className="h-1" />;

        if (line.startsWith('### ') || line.startsWith('## ')) {
          const title = line.replace(/^#{2,3}\s+/, '');
          return (
            <div key={i} className="font-extrabold text-sky-300 text-sm pt-0.5">
              {renderInline(title)}
            </div>
          );
        }

        if (line.startsWith('- ') || line.startsWith('• ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 mt-2 shrink-0" />
              <div className="flex-1">{renderInline(line.slice(2))}</div>
            </div>
          );
        }

        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={i} className="flex items-start gap-2 pl-0.5">
              <span className="text-xs font-extrabold font-mono-num text-sky-300 mt-0.5 shrink-0">
                {numMatch[1]}.
              </span>
              <div className="flex-1">{renderInline(numMatch[2])}</div>
            </div>
          );
        }

        if (line.startsWith('→ ')) {
          return (
            <div
              key={i}
              className="mt-1 px-3 py-1.5 rounded-xl bg-sky-500/10 border border-sky-400/25 text-sky-100 text-xs leading-relaxed"
            >
              {renderInline(line)}
            </div>
          );
        }

        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
};
