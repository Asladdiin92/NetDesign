import { useMemo } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import type { ReactNode } from 'react';

interface IosCodeViewerProps {
  title: string;
  code: string;
  copiedRecently: boolean;
  onCopy: () => void;
}

const IOS_KEYWORD_PREFIXES = [
  'interface range',
  'interface',
  'encapsulation dot1Q',
  'switchport port-security',
  'switchport trunk',
  'switchport access',
  'switchport voice',
  'switchport mode',
  'switchport nonegotiate',
  'ip dhcp excluded-address',
  'ip dhcp pool',
  'ip access-list extended',
  'ip access-group',
  'ip nat inside source',
  'ip nat inside',
  'ip nat outside',
  'ip default-gateway',
  'ip domain-name',
  'ip ssh version',
  'ip address',
  'ip route',
  'no ip domain-lookup',
  'no ip address',
  'no passive-interface',
  'no shutdown',
  'passive-interface',
  'spanning-tree bpduguard',
  'spanning-tree portfast',
  'router ospf',
  'access-list',
  'default-router',
  'dns-server',
  'option 150 ip',
  'network',
  'hostname',
  'service password-encryption',
  'enable secret',
  'banner motd',
  'username',
  'crypto key generate',
  'line console',
  'line vty',
  'transport input',
  'logging synchronous',
  'login local',
  'exec-timeout',
  'description',
  'configure terminal',
  'write memory',
  'enable',
  'remark',
  'permit',
  'deny',
  'vlan',
  'name',
  'shutdown',
  'exit',
  'end',
];

const IPV4_REGEX = /(\b(?:\d{1,3}\.){3}\d{1,3}\b)/g;

function highlightArguments(args: string): ReactNode[] {
  const parts = args.split(IPV4_REGEX);
  return parts.map((part, idx) => {
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(part)) {
      return (
        <span key={idx} className="text-amber-300">
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderIosLine(line: string): ReactNode {
  const trimmed = line.trim();
  if (!trimmed) return ' ';

  if (trimmed.startsWith('!')) {
    const isSectionHeader = /^!\s*(?:---|===|###)/.test(trimmed);
    return (
      <span className={isSectionHeader ? 'text-sky-400/90 font-medium' : 'text-slate-500'}>
        {line}
      </span>
    );
  }

  const leadingWhitespaceMatch = line.match(/^(\s*)/);
  const leadingWhitespace = leadingWhitespaceMatch ? leadingWhitespaceMatch[1] : '';

  for (const keyword of IOS_KEYWORD_PREFIXES) {
    if (trimmed === keyword || trimmed.startsWith(`${keyword} `)) {
      const rest = trimmed.slice(keyword.length);
      let keywordClass = 'text-sky-400';

      if (keyword === 'deny' || keyword === 'shutdown') {
        keywordClass = 'text-rose-400';
      } else if (
        keyword === 'permit' ||
        keyword === 'no shutdown' ||
        keyword === 'switchport port-security' ||
        keyword === 'spanning-tree bpduguard' ||
        keyword === 'transport input'
      ) {
        keywordClass = 'text-emerald-400';
      } else if (keyword === 'remark' || keyword === 'description') {
        keywordClass = 'text-indigo-300';
      }

      return (
        <>
          {leadingWhitespace}
          <span className={keywordClass}>{keyword}</span>
          {rest ? <span className="text-slate-200">{highlightArguments(rest)}</span> : null}
        </>
      );
    }
  }

  return <span className="text-slate-200">{highlightArguments(line)}</span>;
}

export function IosCodeViewer({ title, code, copiedRecently, onCopy }: IosCodeViewerProps) {
  const lines = useMemo(() => code.split('\n'), [code]);

  return (
    <div
      data-testid="ios-terminal-viewer"
      className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070D19] shadow-sm"
    >
      {/* Terminal Top Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0C1426] px-3.5 sm:px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Terminal className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
          <span className="truncate font-mono text-xs font-medium text-slate-200">{title}</span>
          <span className="hidden sm:inline text-xs text-slate-500">·</span>
          <span className="hidden sm:inline shrink-0 font-mono text-xs text-slate-400 tabular-nums">
            {lines.length} lines
          </span>
        </div>

        <button
          type="button"
          onClick={onCopy}
          className="inline-flex shrink-0 min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-500/60 hover:text-sky-300 transition-colors whitespace-nowrap"
        >
          {copiedRecently ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy Script</span>
            </>
          )}
        </button>
      </div>

      {/* Scrollable Monospace Code Body */}
      <div className="max-h-[580px] overflow-auto">
        <pre className="m-0 py-3 font-mono text-[12.5px] leading-6 text-slate-200">
          <code data-testid="ios-code-content" className="block min-w-max">
            {lines.map((line, index) => (
              <div
                key={index}
                className="flex px-3 sm:px-4 hover:bg-slate-800/40 transition-colors"
              >
                <span
                  aria-hidden="true"
                  className="mr-4 w-8 shrink-0 select-none text-right text-slate-600 tabular-nums"
                >
                  {index + 1}
                </span>
                <span className="whitespace-pre">{renderIosLine(line)}</span>
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
