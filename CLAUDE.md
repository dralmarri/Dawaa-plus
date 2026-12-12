# Dawaa+ Project Instructions

## Branch: everything goes to the store (`main`)
- **All changes are for the store** (App Store / all users). Work on `main`; do not ask which build the change is for (the owner asked to stop asking, Nov 2026).
- The old `personal-healthkit` branch is retired: it was made identical to `main` when the owner removed all Apple Health features. Don't develop on it or merge into it.
- Never add HealthKit to `main`: no `@capgo/capacitor-health`, no `App.entitlements`/`CODE_SIGN_ENTITLEMENTS`, no `NSHealth*` Info.plist keys, no `EcgPlugin`/`PedometerPlugin`/`DawaaBridgeViewController`, no `/activity` page. App Store review rejects binaries that link HealthKit without justification.

## Git — Standing Rules
- After **every code change**, run `npm run build` to verify no errors, then commit and push to `origin main`.
- Always pull before pushing: `git pull origin main --no-rebase` if there are divergent branches.
- Commit messages should be concise and descriptive in English.

## Project
- Framework: Capacitor 8 + React 18 + TypeScript + Vite + Tailwind
- Backend: Supabase (PostgreSQL + Auth)
- iOS Bundle ID: `dev.a0.apps.mymeds539` (the live App Store app, id 6759831259; `com.dawaaplus.app` was never released, don't switch to it)

## After each change, tell the user to run
```bash
cd ~/Downloads/Dawaa-plus
git stash
git checkout main
git pull origin main
npm install
npm run build
npx cap sync ios
```
Then in Xcode: ⇧⌘K (Clean) → ▶ (Run).

## iOS release (App Store only, no Google Play)
When the owner asks for a release, do all of it, then report the result. Run it on the owner's Mac, in the clean clone `~/Dawaa-plus-release` (not `~/Downloads/Dawaa-plus`, which is their own working copy).
1. `git pull origin main --no-rebase`, then `node scripts/asc.mjs status` for the live version and last build number.
2. Bump `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` (both configurations) in `ios/App/App.xcodeproj/project.pbxproj`, and the version shown in `src/pages/SettingsPage.tsx`. Skip if the version on `main` is already uploaded but not yet released.
3. Write What's New in `release-notes/<version>/ar-SA.txt` and `en-US.txt`. Commit and push.
4. `scripts/ios-release.sh --upload` (signs with the Admin API key in `~/Keys/muslim-routine/asc.env`).
5. When the build is `VALID`: `node scripts/asc.mjs submit <version> <build>` to check, then again with `--confirm` to send it to App Review. It goes live automatically once approved. Only submit when the owner asked for a release.

Fallback without the Mac: run the `iOS → TestFlight` GitHub Actions workflow, which uses the same script.

## Workflow preferences
- Work through tasks one at a time, sequentially. Never run multiple parallel threads/subagents on this project — the owner wants usage limits conserved.
- Ask before any force-push or permanent deletion.
