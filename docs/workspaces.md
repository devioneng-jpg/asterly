# Workspaces and User Access

## Overview
A workspace is the main account container in Asterly. Users can belong to one or more workspaces.

## Roles
Asterly supports four roles:
- Owner: full access to billing, users, settings, and security.
- Admin: manages users, settings, and integrations.
- Member: uses analytics features but cannot manage billing or security.
- Viewer: read-only access.
- Super-admin: supercedes admin to allow them to be able to look into logs and debug platform doe customers,

## Common Issues

### Invite email not received
Invite emails may fail if the invite expired, the user was previously removed, domain restrictions are enabled, or the email was blocked by spam filtering. Admins can resend invites under Settings → Members.

### User cannot access workspace
A user may not have access if they are using the wrong email, their invite expired, SSO is required, or their account was deactivated.

### Domain restrictions
Enterprise workspaces can restrict membership to approved email domains. If domain restrictions are enabled, users outside the approved domain cannot join.

### Transfer ownership
Only the current Owner can transfer ownership. Ownership transfer is available under Settings → Workspace → Ownership.

## Escalation Rules
Escalate to Support if:
- The Owner is unavailable and ownership must be transferred.
- The user cannot access a workspace after SSO login.
- A user was removed but still appears to have access.
- Domain restrictions are blocking an urgent executive user.

## Approved Support Response
Support agents may explain roles, invite troubleshooting, and workspace settings. Support agents should not manually add users without admin approval.