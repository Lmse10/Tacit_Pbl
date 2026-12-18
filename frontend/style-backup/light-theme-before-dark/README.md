# TACIT Light Theme Backup

This backup captures the active CSS theme immediately before applying the premium dark theme. It is separate from the app's imports.

## Files

- `index.css` — copy of `frontend/src/index.css`, imported by `frontend/src/main.tsx` and used for the active application styles and theme tokens.
- `App.css` — copy of `frontend/src/App.css`; currently not imported by the application, preserved as an existing stylesheet.

## Restore this light theme

From the project root, copy `frontend/style-backup/light-theme-before-dark/index.css` over `frontend/src/index.css`. Restore `App.css` from this folder too only if its active source file has changed.

The earlier `frontend/style-backup/original-theme/` folder contains the original pre-redesign theme. Neither backup folder is imported by the application. Do not edit these backup copies.
