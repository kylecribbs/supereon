---
sessionID: ses_19dd70dfbffebgYV6gEmwNORRH
baseMessageCount: 0
updatedAt: 2026-05-26T02:46:00.137Z
---

# i just attempted to login to the application and it failed several times and i had to iterate with an ai model to get it working. Once logged in the UI looks nice suprisingly... However, there were a few things, when i went to connect a specific ai model to it, i only had an option for the big names, The custom feature looked to simple and did not have very good instructions.. When i created a workspace it errored with a 404. These features we have been discussing all day are very important but we are not doing our part on quality control. When i have an application and build a feature i need it to work the first time, every time. So why is this not the case? Build things with value, of importance, and of quality. Lets run through the entire app and test it all. For everything that is not working, lets continue to iterate and fix until its fully working. I want you to do this fully autonmous without me

## Current spec

User wants fully autonomous QA and fix-as-you-go across the entire application. Testing will use both browser automation against the running dev server at 127.0.0.1:55733 and code-level analysis. Login credentials will be found from the codebase/seed data. Expected AI providers will be inferred from the codebase. Known issues to prioritize: broken login flow, limited AI model options with poor custom endpoint UX, and 404 on workspace creation. All bugs found will be fixed immediately during the pass.

## Q&A history

Q: How should I test the application?
A: Both — browser automation for UI flows, plus code-level test runs

Q: When I find a bug, what should I do?
A: Fix it immediately and keep testing (autonomous fix-as-you-go)
