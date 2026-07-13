# Security

## Overview
Asterly follows security-first support practices. Support agents must protect customer data, avoid exposing secrets, and escalate high-risk issues.

## Sensitive Data
Sensitive data includes:
- API keys
- Passwords
- Access tokens
- Customer PII
- Billing information
- Private customer analytics data

Support agents should never request or display sensitive data.

## Common Issues

### Exposed API key
If a customer exposes an API key, they should revoke the key immediately, create a new key, and review recent API activity. If the key had production access, escalate to Security.

### Suspicious login
If a customer reports a suspicious login, they should reset their password, review active sessions, enable SSO or MFA if available, and review audit logs.

### SSO configuration issue
SSO issues may be caused by incorrect metadata, mismatched domains, expired certificates, or incorrect attribute mapping.

### Audit logs
Enterprise customers can access audit logs under Settings → Security → Audit Logs. Logs include user login, invite, role change, API key, and integration events.

## Escalation Rules
Escalate to Security if:
- A production API key was exposed.
- A customer reports unauthorized access.
- Audit logs show suspicious activity.
- The issue involves PII exposure.
- The customer is asking about compliance or legal obligations.

## Approved Support Response
Support agents may provide immediate containment steps. Support agents should not make legal, compliance, or breach determinations.