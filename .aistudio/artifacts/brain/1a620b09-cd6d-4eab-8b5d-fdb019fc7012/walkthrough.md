# Security Summary

**Reviewed Files**: `vite.config.ts`, `package.json`, `index.html`, `public/`, `firestore.rules`, `src/firebase.ts`, `src/contexts/FirebaseContext.tsx`, `src/utils/onlineMesa.ts`, `src/utils/onlineConfig.ts`, `dist/`
**Issues Resolved**: 3

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Netlify Publish Hygiene (`dist/`) | `vite.config.ts` | 30 | Chat attachment screenshots and an unused standalone HTML prototype under `public/assets/aistudio/` were copied verbatim into the production `dist/` folder, and source maps were not explicitly disabled. | Medium | Fixed | Configured `build: { sourcemap: false }` and added an automated `netlify-dist-hygiene` Vite `closeBundle` hook that removes any `.map` files and strips unreferenced `assets/aistudio/` artifacts from `dist/` on every build. Added `public/_redirects` and `public/_headers` for safe Netlify SPA routing and `nosniff` / `Referrer-Policy` headers. |
| Browser Console PII Exposure (F12) | `src/firebase.ts` | 66 | `handleFirestoreError` serialized signed-in user `email`, `userId`, `tenantId`, and `providerData` emails into `console.error` and thrown `Error` strings whenever a Firestore call failed. | Medium | Fixed | Removed all user PII (`authInfo`) from `FirestoreErrorInfo` and `handleFirestoreError`, and restricted non-fatal Firestore/network retry warnings in `src/firebase.ts` and `src/utils/onlineMesa.ts` to `import.meta.env.DEV`. |
| Unnecessary Denied Boot Probe (F12 Network) | `src/firebase.ts` | 126 | `testConnection()` called `getDocFromServer(doc(db, 'test', 'connection'))` on every app load, triggering a guaranteed `403 Permission Denied` response against default-deny `firestore.rules` in F12 Network/Console. | Low | Fixed | Removed the `/test/connection` probe so app boot generates zero denied Firestore requests. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & API Keys | `.env.example`, `src/`, `dist/` | Zero server API keys (`GEMINI_API_KEY`, OAuth secrets, service accounts) exist in `src/` or `dist/`. Admin bootstrap uses a one-way SHA-256 hash so no admin email literal is bundled in client JavaScript. |
| Database Access Control (Anti-F12) | `firestore.rules` | Enforces default-deny across unmatched collections, email-verified Global Admin checks, immutable role/status/tier/slot fields for standard users, and server-timestamp validation. |
| Safe Rendering & URLs | `src/utils/zaiStorage.ts`, `src/` | Zero `innerHTML`, `document.write`, `dangerouslySetInnerHTML`, or `eval()` in `src/`. Markdown and links render via React elements with `http:`/`https:` URL validation. |
| Dependencies | `package.json`, `bun.lock` | `bun audit` reported 0 known vulnerabilities. Added `verify:publish` (`tsc --noEmit && vite build`) for automated build verification. |

## PoC Verification

### 1. Unused Chat Attachments & HTML Prototypes in Netlify `dist/`

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unwanted Static Artifacts in Publish Output |
| Impact | Medium |
| Affected File | `vite.config.ts:30` |
| Test Scenario | Running a production build (`vite build`) while `public/assets/aistudio/` contains unreferenced PNGs and an HTML prototype (`zai_gest_o_de_conhecimento_minimalista_8__904220bd.html`). |

#### How It Was Fixed
Added explicit `build.sourcemap: false` and a `netlify-dist-hygiene` `closeBundle` step in `vite.config.ts` that scans `src/` and `index.html` and deletes unreferenced `dist/assets/aistudio/` entries plus any `.map` files before finishing the build.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `vite build` copies `public/` into `dist/`. | Unreferenced attachments enter `dist/assets/aistudio/`. |
| 2 | `netlify-dist-hygiene` runs in `closeBundle` (`vite.config.ts:30`), checks `src/` and `index.html` for each filename, and prunes unmatched entries. | All 6 unreferenced files and the `dist/assets/aistudio/` folder are deleted. |
| 3 | `walkRemoveMaps` scans `dist/` for `.map` files. | **Verified Clean** — zero `.map` files and zero `aistudio` files remain in `dist/`. |

#### Conclusion
**Fix Verified** - Every production build automatically produces a clean Netlify `dist/` folder free of source maps and unreferenced chat artifacts.

### 2. PII & Denied `/test/connection` Probe in Browser DevTools (F12)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Browser Console PII Disclosure & Noisy Denied Boot Request |
| Impact | Medium |
| Affected File | `src/firebase.ts:66` |
| Test Scenario | App boot and a simulated Firestore `permission-denied` call while signed in with a verified Google account. |

#### How It Was Fixed
Removed `authInfo` (`email`, `userId`, `providerInfo`, `tenantId`) from `FirestoreErrorInfo` and `handleFirestoreError`, gated diagnostic console warnings behind `import.meta.env.DEV`, and removed the denied `/test/connection` Firestore read from `testConnection()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | App mounts `FirebaseProvider` and runs `testConnection()`. | Returns immediately without hitting `/test/connection` (`403` eliminated). |
| 2 | A Firestore call throws `permission-denied` and invokes `handleFirestoreError` (`src/firebase.ts:66`). | Constructs `{ error, operationType, path }` with no email, UID, or provider details. |
| 3 | In production builds (`import.meta.env.PROD`), `console.warn` is skipped and `formatFriendlyFirebaseError` displays a safe Portuguese message. | **Handled Safely** — zero PII or JSON dumps appear in F12 Console. |

#### Conclusion
**Fix Verified** - Browser DevTools F12 no longer receives signed-in user emails or boot-time denied Firestore errors.
