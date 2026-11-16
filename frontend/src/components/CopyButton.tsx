import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { cn } from './Layout';

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  title?: string;
  className?: string;
  iconSize?: number;
  variant?: 'ghost' | 'badge' | 'button';
  size?: 'xs' | 'sm' | 'md';
}

export function CopyButton({
  text,
  label,
  copiedLabel = 'Copied!',
  title = 'Copy to clipboard',
  className,
  iconSize,
  variant = 'ghost',
  size = 'sm',
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    if (!text) return;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        // Fallback for non-HTTPS or iframe contexts
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        textArea.remove();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  const defaultIconSize = iconSize ?? (size === 'xs' ? 12 : size === 'sm' ? 14 : 16);

  const variantStyles = {
    ghost: 'text-slate-400 hover:text-slate-700 hover:bg-slate-100/80 rounded p-1',
    badge: 'bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200/90 rounded-md px-2 py-0.5 font-mono text-xs shadow-2xs',
    button: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold shadow-xs',
  };

  const sizeStyles = {
    xs: 'text-[11px] gap-1',
    sm: 'text-xs gap-1.5',
    md: 'text-sm gap-2',
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied to clipboard!' : title}
      className={cn(
        'inline-flex items-center justify-center transition-all cursor-pointer font-medium select-none no-print',
        variantStyles[variant],
        sizeStyles[size],
        copied && 'text-emerald-700 bg-emerald-50 border-emerald-300',
        className
      )}
      aria-label={label || title}
    >
      {copied ? (
        <Check size={defaultIconSize} className="text-emerald-600 animate-in zoom-in-75 duration-150" />
      ) : (
        <Copy size={defaultIconSize} className="transition-transform active:scale-90" />
      )}
      {label && <span>{copied ? copiedLabel : label}</span>}
    </button>
  );
}

export default CopyButton;

