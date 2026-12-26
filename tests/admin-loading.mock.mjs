import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const exists = path => existsSync(new URL(path, import.meta.url));

const root = "../src/app/admin/(workspace)/";
const layout = read(root + "layout.tsx");
const overview = read(root + "page.tsx");
const modulePage = read(root + "[section]/page.tsx");
const dashboardLoading = read(root + "loading.tsx");
const moduleLoading = read(root + "[section]/loading.tsx");
const shell = read("../src/components/admin/layout/admin-shell.tsx");
const skeleton = read("../src/components/admin/layout/admin-skeleton.tsx");
const css = read("../src/app/globals.css");
const login = read("../src/app/admin/login/form.tsx");

assert.ok(!exists("../src/app/admin/page.tsx"), "Remove the old dashboard route to avoid duplication");
assert.ok(!exists("../src/app/admin/[section]/page.tsx"), "Remove the old module route to avoid duplication");
assert.ok(exists("../src/app/admin/login/page.tsx"));
assert.ok(exists("../src/app/admin/access-denied/page.tsx"));
assert.match(layout, /await getAdminAccess\(\)/);
assert.match(layout, /<AdminShell[\s\S]+\{children\}[\s\S]+<\/AdminShell>/);
assert.match(layout, /Checking administrator access/);
assert.ok(!layout.includes("AdminSkeleton"));
assert.match(shell, /useSelectedLayoutSegment\(\)/);
assert.match(shell, /<aside className="nmad-sidebar">/);
assert.match(shell, /<header className="nmad-header">/);
assert.match(shell, /<main id="admin-main"[^>]+>\{children\}<\/main>/);
assert.match(dashboardLoading, /<AdminSkeleton \/>/);
assert.match(moduleLoading, /<AdminSkeleton variant="module" \/>/);
for (const page of [overview, modulePage]) {
  assert.match(page, /await getAdminAccess\(\)/);
  assert.match(page, /redirect\("\/admin\/login"\)/);
  assert.match(page, /redirect\("\/admin\/access-denied"\)/);
  assert.ok(!page.includes("AdminShell"));
}
assert.match(modulePage, /!canVisitSection\(result\.access, section\)/);
for (const forbidden of ["nmad-sidebar", "nmad-header", "nmad-workspace", "nmad-main-area", "<aside", "<header", "<main", "href=", "getAdminAccess", "email"]) {
  assert.ok(!skeleton.includes(forbidden), `Content skeleton must not include ${forbidden}`);
}
assert.match(skeleton, /role="status".*Loading administrator content/);
assert.match(skeleton, /className="nmad-skeleton" aria-hidden="true"/);
assert.ok(skeleton.includes("nmad-metrics"));
assert.ok(skeleton.includes("nmad-skeleton-module-panel"));
assert.ok(!login.includes("Signing in…"));
assert.ok(!css.includes("nmad-skeleton-side-block"));
assert.match(css, /\.nmad-skeleton \.nmc-skeleton \{ animation: none; \}/);
console.log("PASS: persistent workspace shell, page-only skeletons, role guards, unchanged public routes, and accessible loading styles.");
