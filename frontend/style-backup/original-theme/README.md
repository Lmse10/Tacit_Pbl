# Original TACIT Theme Backup

This folder preserves the frontend stylesheets as they existed before future visual redesign work. The backup is not imported by the application.

## Files backed up

- `index.css` — copied from `frontend/src/index.css`. This is the active global stylesheet imported by `frontend/src/main.tsx`; it contains the application layout rules, theme variables, colors, responsive styles, and component styles.
- `App.css` — copied from `frontend/src/App.css`. This file is currently not imported by the application, but is preserved as an existing frontend stylesheet.

## Restore the original appearance

From the project root, copy `frontend/style-backup/original-theme/index.css` over `frontend/src/index.css`. If `frontend/src/App.css` has also been changed and needs restoring, copy the backed-up `App.css` over it too. The backup files remain separate from app imports and should not be edited.

Restoring these stylesheets does not change React components, API integrations, authentication, permissions, language switching, backend code, or Supabase data.
