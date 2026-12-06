import workspaceCss from '../styles/workspace.css?inline';
import capabilityCss from '@linked.archi/capability-map/style.css?inline';
import reportCss from '@linked.archi/report-view/style.css?inline';

const css = `${workspaceCss}\n${capabilityCss}\n${reportCss}`;

/**
 * The workspace's one stylesheet, put into each shadow root and nowhere else (WD-8, Req 1.5).
 * A constructed sheet is shared by every instance; where constructed sheets are not supported, a
 * <style> element inside the shadow root does the same.
 */
let shared: CSSStyleSheet | null | undefined;

function constructedSheet(): CSSStyleSheet | null {
  if (shared !== undefined) return shared;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shared = sheet;
  } catch {
    shared = null;
  }
  return shared;
}

export function adoptStyles(root: ShadowRoot): void {
  const sheet = constructedSheet();
  if (sheet !== null && 'adoptedStyleSheets' in root) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    return;
  }
  const style = document.createElement('style');
  style.textContent = css;
  root.prepend(style);
}
