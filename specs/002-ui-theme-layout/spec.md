# Feature Specification: UI Theme & Layout Refresh

**Feature Branch**: `002-ui-theme-layout`  
**Created**: 2026-07-14  
**Status**: Complete  

**Input**: Civic Trust theme and cleaner layouts for IntelliHire client (PESO Sto. Tomas).

## User Scenarios & Testing

### User Story 1 - Design system & readable chrome (Priority: P1)

Visitors and staff see a consistent teal/navy + amber theme, Fraunces/Source Sans type, and calm backgrounds without purple blob decoration.

**Independent Test**: Open `/` and `/login` — brand typography and primary button colors match Civic Trust tokens.

### User Story 2 - Public & auth layout (Priority: P1)

Landing hero leads with IntelliHire brand + PESO line + CTAs; auth forms have solid surfaces and visible input text.

**Independent Test**: First viewport of `/` and complete sign-in typing are readable.

### User Story 3 - Dashboard shells (Priority: P1)

Applicant/admin/employer dashboards share calm page-shell + restyled sidebar, same token set as public site.

**Independent Test**: Login as admin and applicant — left nav and content background match theme, no purple blobs.

## Requirements

- **FR-001**: CSS tokens MUST define Civic Trust primary (teal/navy), accent (amber), cool off-white background.
- **FR-002**: Root layout MUST use Fraunces (display) + Source Sans 3 (UI); default theme light.
- **FR-003**: Header, sidebar, footer MUST remove purple/pink blob decorations.
- **FR-004**: Auth inputs MUST use high-contrast text on solid surfaces.
- **FR-005**: Landing hero MUST brand-first (IntelliHire, one support line, CTA group).
- **FR-006**: Dashboard layouts MUST use shared `.page-shell` / `.surface` utilities.

## Success Criteria

- **SC-001**: `/` first viewport reads as IntelliHire for PESO, not generic SaaS purple.
- **SC-002**: Typed text on `/login` is clearly visible.
- **SC-003**: Dashboard shells share the same primary token as public pages.

## Assumptions

- Work is in `IntelliHire-Client`; Spec Kit docs live in SmartJob server repo.
- Hire-loop Spec `001` remains unchanged.
