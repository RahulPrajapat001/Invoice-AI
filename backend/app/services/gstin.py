"""GSTIN checks.

A GSTIN has 15 characters:
  2 digits state code | 10 chars PAN | 1 entity number | 'Z' | 1 checksum
e.g. 29ABCDE1234F1Z5  (29 = Karnataka)

The last character is a checksum computed from the first 14, so a single
misread character (an LLM reading 8 as B, say) is usually caught.
"""
import re

CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")

STATES = {
    "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
    "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
    "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra",
    "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
    "34": "Puducherry", "35": "Andaman & Nicobar", "36": "Telangana", "37": "Andhra Pradesh",
    "38": "Ladakh", "97": "Other Territory",
}


def checksum_char(first14: str) -> str:
    total = 0
    for i, ch in enumerate(first14):
        factor = 1 if i % 2 == 0 else 2
        product = CHARS.index(ch) * factor
        total += product // 36 + product % 36
    return CHARS[(36 - total % 36) % 36]


def normalize(gstin: str | None) -> str | None:
    if not gstin:
        return None
    g = re.sub(r"[\s-]", "", gstin).upper()
    return g or None


def check(gstin: str) -> str | None:
    """Return a problem description, or None if the GSTIN looks valid."""
    if len(gstin) != 15:
        return f"should be 15 characters, has {len(gstin)}"
    if not GSTIN_RE.match(gstin):
        return "format is wrong"
    if gstin[:2] not in STATES:
        return f"unknown state code {gstin[:2]}"
    if checksum_char(gstin[:14]) != gstin[14]:
        return "checksum digit does not match (likely a misread character)"
    return None


def state_code(gstin: str | None) -> str | None:
    if gstin and len(gstin) >= 2 and gstin[:2] in STATES:
        return gstin[:2]
    return None
