# Security Policy

**Project:** BookMyFunction Website  
**Repository:** BookMyFunction

BookMyFunction takes the security of its website, customer information, vendor information, booking records, and connected services seriously. This document explains which versions are covered and how to report a suspected security vulnerability.

## Supported Versions

Security fixes are intended for the currently maintained version of the BookMyFunction website.

| Version | Supported |
| --- | --- |
| Current production version | Yes |
| Older or unsupported versions | No guarantee of security updates |

## Reporting a Vulnerability

If you believe you have found a security vulnerability:

1. **Do not** publish the vulnerability, exploit code, screenshots containing personal information, or technical details in a public GitHub issue, discussion, or social-media post.
2. Report it privately through GitHub:
   - Open the BookMyFunction repository.
   - Select **Security**.
   - Choose **Report a vulnerability** or **Private vulnerability reporting**, if enabled.
3. Include as much of the following information as you safely can:
   - A clear description of the suspected issue.
   - The affected page, feature, endpoint, or component.
   - Steps to reproduce the issue in an account or environment you are authorised to test.
   - The potential impact.
   - Relevant logs or screenshots, with passwords, tokens, personal data, and other secrets removed.

Please do not access, modify, download, or disclose another person's data while testing. Do not perform denial-of-service testing, social engineering, or tests that could disrupt the service.

If private vulnerability reporting is not available in the repository, contact the repository owner privately using a verified contact method published by BookMyFunction. Do not put sensitive details in a public issue.

## What to Expect

The project maintainer will review the report, may request additional information, and will work to assess and address a confirmed issue. Please allow reasonable time for investigation and remediation. Do not assume a report is fixed until the maintainer confirms it.

We ask reporters to keep the issue confidential while it is being investigated and resolved.

## Security Practices

The project should be maintained using appropriate safeguards, including:

- Restricting repository and deployment access to authorised people.
- Enabling two-factor authentication for accounts with repository access.
- Protecting the production branch and reviewing changes before deployment.
- Keeping dependencies and build tools updated.
- Storing private keys, service-account credentials, and other secrets outside client-side website code and source control.
- Applying least-privilege access controls and secure Firebase rules, where Firebase is used.
- Restricting API keys to the services and origins that need them.
- Reviewing GitHub Actions permissions and deployment secrets.

This policy describes the project's vulnerability-reporting process. **It does not, by itself, secure the website, configure GitHub protections, change Firebase rules, or guarantee that the application is free of vulnerabilities.** Those controls must be configured and tested separately.

Thank you for helping keep BookMyFunction and its users safe.
