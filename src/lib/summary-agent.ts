/**
 * The summary "agent": after each entry it gathers every note, scrapes every linked page,
 * joins it all into one text, and asks Claude for a summary.
 */
import { applyGeneratedName, cachePage, getCachedPage, getProject, saveSummary } from './db';
import { nameNotes, summarize } from './claude';
import { proxyErrorMessage } from './nango';
import { findUrls } from './utils';
import { scrapeText } from './web';

export async function pageText(url: string): Promise<string> {
  const cached = await getCachedPage(url);
  if (cached !== undefined) return cached;
  try {
    const text = await scrapeText(url);
    await cachePage(url, text);
    return text;
  } catch (err) {
    return `[Could not read this page: ${proxyErrorMessage(err)}]`;
  }
}

/** Called after the first note: ask Claude for a short name and put it in the title. */
export async function nameFromFirstNote(projectId: string): Promise<void> {
  const project = await getProject(projectId);
  const first = project?.entries[0];
  if (!first) return;
  try {
    const pages = await Promise.all(findUrls(first.text).map(async (url) => `Linked page ${url}:\n${await pageText(url)}`));
    const name = await nameNotes([`First note:\n${first.text}`, ...pages].join('\n\n---\n\n'));
    await applyGeneratedName(projectId, name);
  } catch (err) {
    // Naming is a nice-to-have; the page keeps its default title if it fails.
    console.error('Naming failed:', err);
  }
}

export async function refreshSummary(projectId: string): Promise<void> {
  const project = await getProject(projectId);
  if (!project || project.entries.length === 0) return;
  const basedOn = project.entries.length;

  try {
    const notes = project.entries.map((e, i) => `Note ${i + 1}:\n${e.text}`).join('\n\n');
    const urls = [...new Set(project.entries.flatMap((e) => findUrls(e.text)))];
    const pages = await Promise.all(urls.map(async (url) => `Linked page ${url}:\n${await pageText(url)}`));

    const fullText = [`Meeting notes for "${project.title}"`, notes, ...pages].join('\n\n---\n\n');
    const text = await summarize(fullText);
    await saveSummary(projectId, { text, basedOn, updatedAt: new Date().toISOString() });
  } catch (err) {
    console.error('Summary failed:', err);
    await saveSummary(projectId, {
      text: project.summary?.text ?? '',
      basedOn,
      updatedAt: new Date().toISOString(),
      error: proxyErrorMessage(err),
    });
  }
}
