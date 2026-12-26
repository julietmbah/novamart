export const variantPageSizes = [5, 10, 20, 50] as const;
export type VariantPageSize = typeof variantPageSizes[number];
export function variantPage(total:number, requestedPage:number, requestedSize:number) {
  const count = Number.isSafeInteger(total) && total > 0 ? total : 0;
  const size = variantPageSizes.find(value => value === requestedSize) ?? 10;
  const pages = Math.max(1, Math.ceil(count / size));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const offset = (page - 1) * size;
  return {page, pages, size, offset, start: count ? offset + 1 : 0, end: Math.min(count, offset + size), total: count};
}
