/**
 * GSTIN checks. A GSTIN has 15 characters:
 *   2 digits state code | 10 chars PAN | 1 entity number | 'Z' | 1 checksum
 * e.g. 29ABCDE1234F1Z5 (29 = Karnataka). The last character is computed from the first 14,
 * so one misread character (the AI reading 8 as B) is usually caught.
 */
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const STATES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
  "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar",
  "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory",
};

export function checksumChar(first14: string): string {
  let total = 0;
  for (let i = 0; i < first14.length; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    total += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (total % 36)) % 36];
}

export function normalize(gstin: string | null | undefined): string | null {
  if (!gstin) return null;
  const g = gstin.replace(/[\s-]/g, "").toUpperCase();
  return g || null;
}

/** A problem description, or null if the GSTIN looks valid. */
export function check(gstin: string): string | null {
  if (gstin.length !== 15) return `should be 15 characters, has ${gstin.length}`;
  if (!GSTIN_RE.test(gstin)) return "format is wrong";
  if (!(gstin.slice(0, 2) in STATES)) return `unknown state code ${gstin.slice(0, 2)}`;
  if (checksumChar(gstin.slice(0, 14)) !== gstin[14]) return "checksum digit does not match (likely a misread character)";
  return null;
}

export function stateCode(gstin: string | null): string | null {
  return gstin && gstin.slice(0, 2) in STATES ? gstin.slice(0, 2) : null;
}
