import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const URL_RE = /https?:\/\/[^\s<>"']+/gi;

/** Every http(s) URL found in a piece of text. */
export function findUrls(text: string): string[] {
  return (text.match(URL_RE) ?? []).map((u) => u.replace(/[).,;:!?]+$/, ''));
}

/** True when the whole entry is a single hyperlink. */
export function isUrl(text: string): boolean {
  const t = text.trim();
  return /^https?:\/\/\S+$/i.test(t) && findUrls(t)[0] === t;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
