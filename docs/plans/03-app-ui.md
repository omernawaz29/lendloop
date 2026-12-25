# Phase 3: Application UI

**Goal:** the routes in spec section 7, plain, consistent and accessible.

## Structure

| Path | Content |
|---|---|
| `src/app/page.tsx` | Public page |
| `src/app/(app)/` | Signed-in layout with navigation; `tools`, `listings`, `requests`, `incoming`, `admin` |
| `src/components/ui/` | Button, field, select, dialog, badge, card, empty state, spinner |
| `src/components/` | Tool card, tool form, request form, request list |
| `src/lib/` | Date formatting, error messages, category and condition labels |

## Notes

- Every signed-in page calls `auth.protect()` itself, not only the shared layout.
- Tailwind 4 with no component library. Dialogs use the native `<dialog>` element.
- Data comes from Convex hooks in client components; pages stay server components where possible.
- The category filter is kept in the URL.
- Loading, empty and error states are part of the shared list component, so no page omits them.
- Buttons disable while a mutation is running.
- Admin navigation is shown from `users.me`; the data itself is protected by `adminQuery`.
- Failed automation and activity history are added to these pages in phase 4.

## Verification

- Component tests for the form validation and error display
- Manual pass in a browser with two users and one admin, at 360 px and desktop widths
- Keyboard-only pass and a contrast check

## Commits

1. Shared components and layout
2. Public page
3. Tools and listings
4. Requests and incoming requests
5. Admin page

## Done when

The full list, request, approve and return journey works through the UI.
