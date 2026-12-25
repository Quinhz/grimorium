# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 2

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Incoming Image Validation | `src/utils/msgMediaDb.ts`, `src/utils/musgaDb.ts` | 42, 544 | Remote peer image and cover checks accepted any `data:image/` prefix, which could allow `data:image/svg+xml` payloads over P2P or Online chat. | Medium | Fixed | Restricted incoming image and cover validation to safe raster base64 MIME types (`png`, `jpeg`, `jpg`, `webp`, `avif`, `gif`). |
| CSV Formula Export | `src/utils/quotaGovernance.ts` | 453 | CSV exports quoted delimiters but left leading formula prefixes (`=`, `+`, `-`, `@`) unescaped in text fields. | Low | Fixed | Prefixed leading formula characters with a leading apostrophe while preserving negative numbers. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & API Keys | `.env.example`, `firebase-applet-config.json`, `src/firebase.ts` | Server keys like `GEMINI_API_KEY` are never bundled into the client; `firebase-applet-config.json` contains only public Firebase web identifiers, and `ADMIN_BOOTSTRAP_HASH` is a one-way SHA-256 hash used only as a UI bootstrap hint. |
| Role & Privilege Checks | `firestore.rules` | Server-side Firestore rules verify `request.auth.token.email_verified == true` and enforce default-deny plus strict field-level diffs so browser DevTools (F12) cannot escalate `role`, `status`, `tier`, `premiumUntil`, or `maxRoomSlots`. |
| PII & Room Isolation | `firestore.rules` | Email addresses are isolated in `/users/{uid}/private/info`, private rooms cannot be listed, and room members/packets/media require active membership. |
| Build Output & Dependencies | `vite.config.ts`, `bun.lock` | Production `dist/assets` ships without source maps (`*.map`), and dependency audit across 473 packages reported zero vulnerabilities. |

## PoC Verification

### Incoming SVG Data URL Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive Image MIME Check |
| Impact | Medium |
| Affected File | `src/utils/msgMediaDb.ts:42` |
| Test Scenario | `data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+` |

#### How It Was Fixed
Incoming image validation now matches an explicit allowlist of raster base64 MIME types (`png`, `jpeg`, `jpg`, `webp`, `avif`, `gif`) instead of any `data:image/*` prefix.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Remote P2P or Online packet enters `isValidIncomingMsgImage(src)` in `src/App.tsx` | Input enters validator |
| 2 | `src/utils/msgMediaDb.ts:42` tests `/^data:image\/(?:png\|jpe?g\|webp\|avif);base64,/i` (and `gif` branch on line 39) | `svg+xml` does not match allowlist |
| 3 | Validator returns `false`, dropping the image before rendering or storing | **Handled Safely** |

#### Conclusion
**Fix Verified** - Untrusted `data:image/svg+xml` payloads sent by remote peers are rejected before storage or rendering.

### CSV Formula Prefix Neutralization
#### Summary
| Field | Value |
|---|---|
| Issue Type | Spreadsheet Formula Injection |
| Impact | Low |
| Affected File | `src/utils/quotaGovernance.ts:455` |
| Test Scenario | `=CMD\|' /C calc'!A0` in an exported `displayName` or `note` field |

#### How It Was Fixed
String cells starting with `=`, `+`, `-`, `@`, tab, or carriage return (excluding negative numeric values) are prefixed with `'` before CSV serialization.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Exported row containing `=CMD\|...` enters `rowsToCsv()` in `src/utils/quotaGovernance.ts:450` | Value enters `esc()` |
| 2 | `src/utils/quotaGovernance.ts:455` matches `/^[=+\-@\t\r]/` and prepends `'` | Prefix neutralized to `'=CMD\|...` |
| 3 | Resulting CSV cell renders as literal text when opened in spreadsheet software | **Handled Safely** |

#### Conclusion
**Fix Verified** - Formula-prefixed strings in exported CSV reports are neutralized as plain text.
