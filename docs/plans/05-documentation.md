# Phase 5: Documentation

**Goal:** someone new can run, understand and assess the project.

Sources: the [changelog](../changelog.md) and the specification.

## README

- What LendLoop does, with screenshots
- Prerequisites, including creating a Clerk application and activating its Convex integration
- Setup and run steps, in order
- Making the first admin
- Triggering the reminder workflow and reading the test inbox
- Architecture and links to the specification and plans
- Security model: access control, signing, secrets
- Known limits: local only, duplicate-email window, reminders need the machine running
- What live deployment would need: a domain, a Clerk production instance, HTTPS through a reverse proxy, real SMTP and backups

## Verification

Clone into an empty directory with fresh volumes and follow the README exactly. Fix every step that needs knowledge not written down.

## Done when

Acceptance criterion 8 passes.
