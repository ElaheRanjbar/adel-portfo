import type { CaseStudy, CaseSection, CaseSectionPart, CaseContentBlock } from './portfolio.models';

/** Accept common pasted contact addresses without permitting unsafe URL schemes. */
export function normalizeSocialLink(input: string): string {
  const value = input.trim();
  if (/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/.test(value)) return `mailto:${value}`;
  if (/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s]*)?$/i.test(value))
    return `https://${value}`;
  return value;
}

/** Move the former page-level media into ordered sections once, preserving existing content. */
export function migrateCaseSections(detail: CaseStudy): void {
  const preceding = [];
  const uniqueId = (base: string) => {
    let id = base;
    for (let n = 2; detail.sections.some((section) => section.id === id); n++) id = `${base}-${n}`;
    return id;
  };
  if (detail.contentBlocks?.length)
    preceding.push({
      id: uniqueId('case-canvas'),
      title: '',
      navTitle: 'Content',
      contentBlocks: detail.contentBlocks,
    });
  if (detail.gallery?.length)
    preceding.push({
      id: uniqueId('case-gallery'),
      title: '',
      navTitle: 'Gallery',
      gallery: detail.gallery,
    });
  detail.sections.unshift(...preceding);
  delete detail.contentBlocks;
  delete detail.gallery;
  for (const section of detail.sections) {
    section.gallery ??= [];
    if (section.contentBlocks?.length) {
      section.html = section.contentBlocks.map(canvasHtml).join('') + sectionHtml(section);
    }
    delete section.contentBlocks;
    section.contentOrder ??= ['slider', 'editor'];
  }
}

export function sectionOrder(section: CaseSection): CaseSectionPart[] {
  return section.contentOrder || ['slider', 'editor'];
}

const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]!,
  );
const textHtml = (value: string) => escapeHtml(value).replace(/\n/g, '<br>');
const imageHtml = (image: string, caption: string, alt = caption, width = '100%') =>
  image
    ? `<figure class="image" style="width:${width}"><img src="${escapeHtml(image)}" alt="${escapeHtml(alt)}">${caption ? `<figcaption>${textHtml(caption)}</figcaption>` : ''}</figure>`
    : '';

/** Rich HTML shared by legacy migration and the editor, without browser-only APIs. */
export function sectionHtml(section: CaseSection): string {
  if (section.html !== undefined) return section.html;
  const quote = section.quote ? `<blockquote><p>${textHtml(section.quote)}</p></blockquote>` : '';
  return [
    section.quoteFirst ? quote : '',
    ...(section.paragraphs || []).map((text) => `<p>${textHtml(text)}</p>`),
    !section.quoteFirst ? quote : '',
    ...(section.subsections || []).map((sub) =>
      [
        sub.heading ? `<h3>${textHtml(sub.heading)}</h3>` : '',
        sub.text ? `<p>${textHtml(sub.text)}</p>` : '',
        imageHtml(sub.image, sub.caption || '', sub.heading || section.title),
      ].join(''),
    ),
  ].join('');
}

function canvasHtml(block: CaseContentBlock): string {
  if (block.type === 'image')
    return imageHtml(
      block.image,
      block.note,
      block.note,
      block.width === 'half' ? '50%' : block.width === 'wide' ? '75%' : '100%',
    );
  if (block.type === 'text')
    return `${block.title ? `<h3>${textHtml(block.title)}</h3>` : ''}<p>${textHtml(block.text)}</p>`;
  const rows = [];
  const columns = block.columns === 3 ? 3 : 2;
  for (let i = 0; i < block.images.length; i += columns) {
    const cells = block.images
      .slice(i, i + columns)
      .map((item) => `<td>${imageHtml(item.image, item.note)}</td>`);
    while (cells.length < columns) cells.push('<td></td>');
    rows.push(`<tr>${cells.join('')}</tr>`);
  }
  return `<figure class="table"><table><tbody>${rows.join('')}</tbody></table></figure>`;
}
