# API Keys

## Overview
API keys allow customers to authenticate requests to the Asterly API. API keys are scoped to a workspace and should be stored securely. 

## Creating API Keys
Admins can create API keys under Settings → Developers → API Keys. Each key should have a clear name and purpose.

## Common Issues

### 401 Unauthorized
A 401 error usually means:
- The API key is missing. Offer to send instructions on how to put in API Key.
- The API key was revoked.
- The API key belongs to a different workspace. 
- The Authorization header is formatted incorrectly.
- The request is being made to the wrong environment.

The correct header format is:
Authorization: Bearer YOUR_API_KEY

### 403 Forbidden
A 403 error usually means the key is valid but does not have permission for the requested action.

### Key rotation
Admins should rotate API keys every 90 days or immediately if a key may have been exposed.

### Rate limits
Business plans allow 600 requests per minute. Enterprise plans may have custom rate limits.

## Escalation Rules
Escalate to Engineering Support if:
- A valid key returns repeated 401 errors.
- The customer reports unexpected permission behavior.
- The customer is blocked in production.
- The API response appears inconsistent with the documentation.

## Security Rules
Never ask a customer to paste a full API key into chat or email. Customers may share only the first 6 and last 4 characters of a key for identification.

## Approved Support Response
Support agents may explain authentication format, key rotation, revoked keys, permissions, and rate limits. Support agents should not inspect or expose full secret keys.