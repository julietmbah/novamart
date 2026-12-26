// Pure input/projection checks. No browser or server credentials enter this module.
export type MfaFactor = {id:string; name:string; status:"verified"|"unverified"};
export type MfaEnrollment = {factorId:string; qrCode:string | null; secret:string};
export type EnrollmentResult = {error:string; enrollment?:MfaEnrollment};
export const isFactorId = (value:unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export const isTotp = (value:unknown): value is string =>
  typeof value === "string" && /^[0-9]{6}$/.test(value);

export function parseFactors(value:unknown): {totp:MfaFactor[]; otherVerified:boolean} | null {
  if (!Array.isArray(value) || value.length > 50) return null;
  const totp:MfaFactor[] = [];
  let otherVerified = false;
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const f = item as Record<string,unknown>;
    if (!isFactorId(f.id) || seen.has(f.id) ||
        (f.status !== "verified" && f.status !== "unverified") || typeof f.factor_type !== "string") return null;
    seen.add(f.id);
    if (f.factor_type === "totp") {
      totp.push({id:f.id,status:f.status,name:typeof f.friendly_name === "string" && f.friendly_name.trim()
        ? f.friendly_name.trim().slice(0,80) : "Authenticator app"});
    } else if (f.status === "verified") otherVerified = true;
  }
  return {totp,otherVerified};
}

// Only render provider-supplied images in an <img> context, never inject SVG
// markup into the page, fetch a remote image, or transmit a TOTP key to a QR service.
function normalizeQrCode(value:unknown):string | null {
  const maxSize = 512 * 1024;
  if (typeof value !== "string" || value.length > maxSize) return null;
  const qr = value.trim();
  const base64Image = /^data:image\/(svg\+xml|png);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(qr);
  if (base64Image) return qr;
  const svgImage = /^data:image\/svg\+xml(?:;(?:utf8|utf-8|charset=utf-8))?,([\s\S]+)$/i.exec(qr);
  let svg = svgImage ? svgImage[1].trim() : qr;
  if (svgImage && !svg.startsWith("<")) {
    try { svg = decodeURIComponent(svg).trim(); }
    catch { return null; }
  }
  // Some providers emit XML declarations/comments before the SVG root.
  const root = svg.replace(/^\uFEFF/, "").replace(/^(?:\s|<\?xml[^?]*\?>|<!--[\s\S]*?-->)+/, "");
  if (!/^<svg(?:[\s/>])/i.test(root)) return null;
  try {
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  } catch { return null; }
}

// Manual entry accepts a Base32 TOTP key only. Normalize presentation
// whitespace/case and optional Base32 padding, not arbitrary characters.
function normalizeSecret(value:unknown):string | null {
  if (typeof value !== "string" || value.length > 256) return null;
  const secret = value.replace(/\s/g, "").toUpperCase();
  return /^[A-Z2-7]{16,128}={0,6}$/.test(secret) ? secret.replace(/=+$/, "") : null;
}

function parseTotpUri(value:unknown):string | null {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const uri = new URL(value);
    if (uri.protocol !== "otpauth:" || uri.hostname !== "totp" ||
        uri.username || uri.password || uri.port || uri.hash ||
        uri.searchParams.getAll("secret").length !== 1) return null;
    const algorithm = uri.searchParams.get("algorithm");
    const digits = uri.searchParams.get("digits");
    const period = uri.searchParams.get("period");
    if ((algorithm && algorithm.toUpperCase() !== "SHA1") ||
        (digits && digits !== "6") || (period && period !== "30")) return null;
    return normalizeSecret(uri.searchParams.get("secret"));
  } catch { return null; }
}

export function parseEnrollment(value:unknown): MfaEnrollment | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string,unknown>;
  if (!isFactorId(v.id) || !v.totp || typeof v.totp !== "object") return null;
  // Some versions omit the redundant type marker. The caller specifically
  // requests TOTP and must independently confirm the new factor in listFactors.
  if ((v.type !== undefined && v.type !== "totp") ||
      (v.factor_type !== undefined && v.factor_type !== "totp")) return null;
  const t = v.totp as Record<string,unknown>;
  const directSecret = normalizeSecret(t.secret);
  const uriSecret = parseTotpUri(t.uri);
  if (directSecret && uriSecret && directSecret !== uriSecret) return null;
  const secret = directSecret ?? uriSecret;
  if (!secret) return null;
  // A valid private manual setup key is enough to enroll; failure to display
  // an image is not an authentication failure. Always discard unsafe URLs.
  return {factorId:v.id,qrCode:normalizeQrCode(t.qr_code),secret};
}

export function hasAuthMethod(claims:unknown, method:"password"|"totp"):boolean {
  if (!claims || typeof claims !== "object") return false;
  const amr = (claims as Record<string,unknown>).amr;
  return Array.isArray(amr) && amr.some(entry => entry && typeof entry === "object" && entry.method === method);
}
export function verifiedAdminClaims(claims:unknown):boolean {
  return Boolean(claims && typeof claims === "object" &&
    (claims as Record<string,unknown>).aal === "aal2" &&
    hasAuthMethod(claims,"password") && hasAuthMethod(claims,"totp"));
}
