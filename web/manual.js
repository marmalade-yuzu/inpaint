import { t } from './language.js';

// The two READMEs are also the offline manuals. Only render the Markdown
// features used there. Text, including code samples, is never parsed as HTML.
function inline(parent, text) {
  const token = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^)]+)\)/g;
  let offset = 0;
  for (const match of text.matchAll(token)) {
    parent.append(text.slice(offset, match.index));
    const [, strong, code, link, url] = match;
    const el = document.createElement(url ? 'a' : strong ? 'strong' : 'code');
    el.textContent = strong || code || link;
    if (url) {
      el.href = url;
      el.rel = 'noreferrer';
      el.target = '_blank';
    }
    parent.append(el);
    offset = match.index + match[0].length;
  }
  parent.append(text.slice(offset));
}

function renderManual(markdown) {
  const doc = document.createDocumentFragment();
  let list, block;
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('```')) {
      if (block) block = null;
      else {
        block = document.createElement('pre');
        doc.append(block);
      }
    } else if (block) block.append(line + '\n');
    else if (line && !line.startsWith('# ') && !line.includes('](README')) {
      const listTag = /^\d+\. /.test(line) ? 'ol' : line.startsWith('- ') ? 'ul' : '';
      if (listTag && list?.localName !== listTag) {
        list = document.createElement(listTag);
        doc.append(list);
      }
      const el = document.createElement(listTag ? 'li' : line.startsWith('## ') ? 'h3' : 'p');
      inline(el, line.replace(/^(## |\d+\. |- )/, ''));
      (list ?? doc).append(el);
    } else list = null;
  }
  return doc;
}

export async function showManual() {
  const dialog = document.getElementById('manual');
  const article = document.getElementById('instructions');
  const chapter = document.getElementById('chapter');
  chapter.hidden = true;
  const lang = document.documentElement.lang;
  if (!dialog.open) dialog.showModal();
  article.textContent = t('Loading…');
  dialog.scrollTop = 0;
  try {
    const res = await fetch(lang === 'zh-CN' ? '/README.zh-CN.md' : '/README.md');
    if (!res.ok) throw Error();
    const content = await res.text();
    if (lang !== document.documentElement.lang) return;
    article.replaceChildren(renderManual(content));
    const headings = Array.from(article.querySelectorAll('h3'));
    chapter.replaceChildren(
      new Option(t('Go to section'), ''),
      ...headings.map((heading, i) => new Option(heading.textContent, String(i))),
    );
    chapter.hidden = false;
    chapter.onchange = () => {
      if (!chapter.value) return;
      const heading = headings[Number(chapter.value)];
      dialog.scrollTop = heading.offsetTop - dialog.querySelector('.row').offsetHeight - 12;
      chapter.value = '';
    };
  } catch {
    if (lang === document.documentElement.lang)
      article.textContent = t('Could not open the manual.');
  }
}
