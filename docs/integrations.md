# Integrations

## Overview
Asterly connects to common business systems including Salesforce, HubSpot, Slack, Segment, and custom webhooks.

## Supported Integrations
- Salesforce
- HubSpot
- Slack
- Segment
- Webhooks
- Snowflake export

## Common Issues

### Salesforce sync failed
Salesforce syncs can fail because OAuth expired, field mappings changed, required fields are missing, or the connected user lacks permission.

### Slack notifications not sending
Slack notifications may fail if the app was removed from the workspace, the channel was archived, permissions changed, or the notification rule was disabled.

### Webhook delivery failed
Webhook delivery can fail because the endpoint returned a non-2xx response, the endpoint timed out, or the signing secret was changed.

### Segment data missing
Segment data may be delayed if the source is paused, events are missing required identifiers, or the destination mapping is incorrect.

## Escalation Rules
Escalate to Integration Support if:
- A production sync has been failing for more than 2 hours.
- Data loss is suspected.
- The customer reports duplicate records.
- OAuth reconnection does not resolve the issue.
- Webhook retries are exhausted.

## Approved Support Response
Support agents may explain common sync failures, reconnection steps, and mapping checks. Support agents should not modify customer integration settings without admin approval.