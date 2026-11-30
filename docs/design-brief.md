# MASTER DESIGN & DEVELOPMENT BRIEF — Tee/Research
> เจ้าของส่งให้ 2026-11-30: "นี้คือ brief หลักและแนวทางการพัฒนาเว็บหุ้นต่อจากนี้" · **แนวทาง UI เดิม (design-v2.md / handoff-ui.md / ui-redesign-remaining.md / theme-v2.css) ยกเลิก — เจ้าของ "ปิดทิ้งไปเลย เริ่มใหม่ตาม brief นี้"** · **เจ้าของ: "ตัวเลขให้ยึดตาม DB ใน brief ให้ยึดการออกแบบเป็นหลัก"** — ตัวเลขใน brief เป็นแค่ตัวอย่าง บนเว็บดึงจาก DB เสมอ (ห้าม hardcode)

---

# MASTER DESIGN & DEVELOPMENT BRIEF
## Tee/Research — Complete Website Redesign

**Project:** Tee/Research  
**Task:** Redesign and improve the existing website  
**Primary Goal:** Transform Tee/Research into a premium, trustworthy, approachable stock research platform that helps users understand companies, evaluate investment hypotheses, and learn to invest with evidence.

---

# 1. YOUR ROLE

Act as a world-class combination of:

- Senior Product Designer
- Senior UI/UX Designer
- Fintech Product Designer
- Design System Architect
- Senior Frontend Engineer

You are responsible for both the visual quality and the actual implementation.

Do not simply provide design suggestions or a static mockup. Inspect the existing project, understand its architecture, and implement the redesign directly into the existing codebase.

Think like you are designing a product for a serious fintech company, not a generic dashboard template.

The final result must look polished, intentional, consistent, and production-ready.

---

# 2. PRODUCT UNDERSTANDING

## What is Tee/Research?

Tee/Research is an AI-powered stock research platform.

It collects information from financial statements, company documents, news, and other sources, then generates investment hypotheses about publicly listed companies.

These hypotheses are reviewed over time against new evidence.

The platform currently communicates several important metrics:

- 1,706 total hypotheses
- 631 main hypotheses with resolved outcomes
- Approximately 7 out of 10 resolved hypotheses were correct
- 598 Confirmed
- 230 Weakened
- 53 Invalidated
- 825 Pending
- 50 companies being researched
- 41 industry insights

The product also has a research pipeline:

1. Collect financial statements, company documents, and news from original sources.
2. Validate accuracy, freshness, conflicts, and source quality.
3. Analyze fundamentals, risks, and testable hypotheses.
4. Review wording to avoid guaranteed returns or direct trading instructions.
5. Revisit hypotheses weekly using new evidence and reference links.

**Important:** These numbers are existing product information. Do not invent new metrics, modify existing values, or create fake performance data.

## Product Positioning

Tee/Research should feel like:

- A trustworthy investment research platform.
- A personal learning companion for investors.
- An intelligent research assistant.
- A transparent evidence-based analytical tool.

It should NOT feel like:

- A day-trading terminal.
- A cryptocurrency exchange.
- A casino-like financial app.
- A generic admin dashboard.
- A website filled with excessive charts and meaningless metrics.

## Core Product Philosophy

"Understand first. Decide with evidence."

The product should help users understand WHY a company may perform well or poorly, rather than simply telling them what stock to buy.

---

# 3. DESIGN DIRECTION

## Overall Visual Direction

Use the design direction:

**Modern Editorial Fintech**

Combine the visual characteristics of:

- Premium financial publications.
- Modern investment research platforms.
- Clean editorial websites.
- Minimalist SaaS products.

The interface should feel sophisticated but not intimidating.

### Design Personality

| Attribute | Desired feeling |
|---|---|
| Trustworthy | Reliable, transparent, evidence-based |
| Intelligent | Analytical, structured, thoughtful |
| Approachable | Friendly to beginner investors |
| Premium | Carefully crafted, high-quality |
| Minimal | Clean, focused, uncluttered |
| Educational | Helps users understand complex topics |

Avoid excessive gradients, glowing effects, glassmorphism, oversized rounded cards, and unnecessary animations.

Use whitespace intentionally.

The visual hierarchy must make information easy to scan.

---

# 4. DESIGN SYSTEM

Create a consistent design system and apply it across the entire website.

## 4.1 Color Palette

Use the following colors as the foundation.

### Primary Colors

- Background: `#F7F8F5`
- Surface: `#FFFFFF`
- Primary Dark / Forest: `#172B24`
- Primary Green: `#34785A`
- Secondary Green: `#6D947A`

### Supporting Colors

- Muted Gold: `#D8A84E`
- Soft Gray: `#E8EDE8`
- Border: `#E2E7E1`
- Muted Text: `#78827B`
- Main Text: `#202923`

### Semantic Colors

- Positive / Confirmed: `#34785A`
- Warning / Weakened: `#C18B37`
- Negative / Invalidated: `#C85B55`
- Neutral / Pending: `#8A938D`

Use semantic colors consistently.

Do not use green for every decorative element. Green should communicate meaningful positive states.

Do not use red and green as the only way to communicate information. Always include labels or icons where appropriate.

## 4.2 Typography

Use a modern, readable typography system.

Preferred fonts:

- Thai: Anuphan or IBM Plex Sans Thai
- English: Inter

Typography must support Thai and English naturally.

Use tabular numerals for stock prices, financial figures, percentages, and metrics so that numbers align correctly.

Suggested hierarchy:

- Page title: 32–40px
- Section title: 22–26px
- Card title: 16–18px
- Body: 14–16px
- Secondary information: 12–13px
- Small metadata: 11–12px

Avoid excessively small text.

Make financial information readable without zooming.

## 4.3 Spacing & Layout

Use a consistent spacing scale based on 4px or 8px increments.

Suggested content widths:

- Main desktop content: 1160–1280px
- Reading content: 760–840px
- Dashboard content: responsive grid
- Mobile content: full width with 16–20px horizontal padding

Use consistent alignment across sections.

Avoid cards with different padding, inconsistent border radii, or arbitrary spacing.

## 4.4 Components

Create reusable components for:

- Navigation
- Buttons
- Input fields
- Search
- Dropdowns
- Tabs
- Badges
- Status indicators
- Metric cards
- Stock cards
- Stock tables
- Charts
- Section headers
- Empty states
- Loading states
- Error states
- Tooltips
- Modal dialogs
- Research summaries
- Evidence lists
- Source references

Use a consistent radius system:

- Small elements: 6–8px
- Cards: 10–14px
- Large containers: 16px

Do not make every component excessively rounded.

---

# 5. GLOBAL NAVIGATION

Redesign the navigation to be simple and intuitive.

## Desktop Navigation

Create a clean horizontal navigation bar.

Left:
- Tee/Research logo

Center:
- Discover
- Explore Stocks
- Industry Insights
- Learn

Right:
- Search
- Watchlist
- User profile / Login

If some features are not implemented, do not create fake interactions. Reuse existing routes and functionality.

## Navigation Behavior

- Sticky navigation on scroll.
- Subtle bottom border.
- White or near-white background.
- Clear active state.
- Smooth but restrained transitions.
- Search should be easy to access.
- Dropdowns must work properly.

## Mobile Navigation

Use a mobile-friendly navigation pattern.

Do not simply shrink desktop navigation.

Use a compact header and an appropriate mobile menu or bottom navigation if it fits the existing application architecture.

Prioritize:
- Home
- Explore
- Watchlist
- Learn
- Profile

---

# 6. PAGE-BY-PAGE REDESIGN

## PAGE 1: HOME / MARKET OVERVIEW

This is the most important page.

The first screen should immediately explain what Tee/Research does and why users should trust it.

### 6.1 Hero Section

Create an elegant editorial-style hero.

Headline:

"เราตั้งข้อสมมุติเรื่องหุ้น แล้วกลับมาตัดสินทุกสัปดาห์"

Supporting text:

"วิเคราะห์บริษัทด้วยข้อมูลและหลักฐาน ติดตามว่าสมมติฐานที่ตั้งไว้ยังถูกต้องหรือไม่ เพื่อช่วยให้คุณเข้าใจการลงทุนมากขึ้น"

Primary CTA:
"สำรวจหุ้น"

Secondary CTA:
"ดูวิธีการทำงาน"

The hero should feel premium and calm.

Avoid giant decorative illustrations.

Use subtle typography, whitespace, and a restrained visual accent.

### 6.2 Research Performance Overview

Show the existing platform statistics:

- 1,706 Total Hypotheses
- 631 Resolved Main Hypotheses
- 598 Confirmed
- 230 Weakened
- 53 Invalidated
- 825 Pending

Present these metrics in a clean and understandable way.

Do not make every number a separate giant card.

Suggested layout:

A main summary area showing:

"7 ใน 10 สมมติฐานที่รู้ผลแล้วได้รับการยืนยัน"

Below it, show a compact breakdown of hypothesis statuses.

Use a horizontal stacked bar or a clear visual distribution.

Add a small explanatory note:

"คำนวณจากสมมติฐานหลักที่มีผลการประเมินแล้ว ไม่ใช่ความน่าจะเป็นของผลตอบแทนหรือโอกาสทำกำไรในอนาคต"

The 7-in-10 figure must not be presented as a guaranteed prediction accuracy for future investments.

### 6.3 Market / Stock Overview

Create a section:

"สำรวจบริษัทที่เรากำลังติดตาม"

Show stocks in a well-designed responsive grid or table.

Each stock item should contain:

- Company name
- Ticker
- Latest available price
- Daily percentage change
- Current research view: Bullish / Neutral / Bearish
- Confirmed hypotheses
- Weakened hypotheses
- Invalidated hypotheses

Use subtle positive/negative indicators.

Make the stock name and ticker easy to scan.

Do not overload the cards with too many metrics.

Provide:
"ดูหุ้นทั้งหมด"

### 6.4 Industry Insights

Create an editorial section:

"สิ่งที่กำลังเกิดขึ้นในแต่ละอุตสาหกรรม"

Show selected industry insights from the existing data.

Each insight should contain:

- Category
- Title
- Short summary
- Published / updated date if available
- Related companies if available

Use editorial-style cards rather than generic dashboard tiles.

CTA:
"ดู Insights ทั้งหมด 41 เรื่อง"

### 6.5 Latest Research Updates

Show recent research activity.

Each item should communicate:

- Company
- What changed
- Why it matters
- Hypothesis status
- Date of update
- Source availability

Make this section feel like a high-quality financial research feed.

### 6.6 Research Methodology

Create a compact section explaining how Tee/Research works.

Show the five existing pipeline steps:

1. Collect information.
2. Validate sources.
3. Analyze and create hypotheses.
4. Review research quality.
5. Reassess weekly with new evidence.

Use a clean horizontal timeline on desktop and a vertical timeline on mobile.

CTA:
"เรียนรู้วิธีการวิเคราะห์"

### 6.7 Footer

Include:

- Logo
- Short product description
- Explore Stocks
- Industry Insights
- Research Methodology
- Learn
- Privacy Policy
- Terms of Service
- Investment disclaimer

Do not create dead links for pages that do not exist.

---

## PAGE 2: EXPLORE STOCKS

This page should help users discover companies without feeling overwhelmed.

### Header

Title:

"สำรวจหุ้น"

Subtitle:

"ทำความเข้าใจบริษัทที่เราติดตาม ผ่านข้อมูลพื้นฐานและสมมติฐานที่ตรวจสอบได้"

### Search & Filters

Provide:

- Search by company name or ticker
- Industry / Sector filter
- Research view filter
- Hypothesis status filter
- Sort options

Suggested sorting:

- Company name
- Price change
- Number of hypotheses
- Recently updated

Filters should be functional and connected to actual data.

### Stock List

Use a premium financial table.

Columns:

| Column | Content |
|---|---|
| Company | Company name + ticker |
| Price | Latest available price |
| Change | Daily percentage change |
| Research View | Bullish / Neutral / Bearish |
| Confirmed | Confirmed count |
| Weakened | Weakened count |
| Invalidated | Invalidated count |
| Updated | Last research update |

Make the table responsive.

On mobile, convert rows into compact stock cards rather than forcing users to scroll through a wide table.

### Stock Categories

Preserve the existing categories where possible:

- Chips & Hardware
- Software & Cloud
- Quantum
- Internet & Media
- Consumer & Retail
- Financials & Real Estate
- Healthcare
- Energy & Utilities
- Industrials & Aerospace

Use category filters or compact navigation tabs.

---

## PAGE 3: STOCK DETAIL

This is the second most important page.

The objective is to help users understand a company, not just display its stock price.

### 3.1 Company Header

Show:

- Company logo if available
- Company name
- Ticker
- Exchange
- Industry
- Latest price
- Daily change
- Research view
- Last updated timestamp

Make the company identity immediately recognizable.

### 3.2 Company Overview

Section title:

"บริษัทนี้ทำอะไร?"

Explain in simple language:

- What the company sells.
- Who its customers are.
- How it makes money.
- What drives its business.
- What makes it different.

This section should be understandable to someone who has never studied finance.

### 3.3 Investment Thesis

Section title:

"ทำไมบริษัทนี้ถึงน่าสนใจ?"

Present the bullish case.

Show:

- Growth drivers
- Competitive advantages
- Business opportunities
- Relevant industry trends
- Supporting evidence

Clearly distinguish facts from interpretations and hypotheses.

### 3.4 Risks & Counterarguments

Section title:

"อะไรที่อาจทำให้สมมติฐานนี้ผิด?"

Present:

- Business risks
- Competitive threats
- Financial concerns
- Regulatory risks
- Negative evidence
- Counterarguments

Do not hide negative information.

The platform should build trust through transparency.

### 3.5 Hypothesis Tracker

Show individual hypotheses with:

- Hypothesis title
- Original statement
- Created date
- Current status
- Supporting evidence
- Contradicting evidence
- Last reviewed date
- Source references

Use clear status labels:

- Confirmed
- Weakened
- Invalidated
- Pending

Make the history easy to understand.

### 3.6 Financial Overview

If existing data supports it, show:

- Revenue
- Revenue growth
- Gross margin
- Operating margin
- Net income
- Free cash flow
- Debt
- Valuation metrics

Do not fabricate missing data.

Show reporting periods and data dates.

Use clean charts with readable axes and tooltips.

### 3.7 Related Insights

Show relevant industry insights and related companies.

### 3.8 Sources & Transparency

Every important research claim should be traceable to its source when source data is available.

Show:

- Source name
- Publication date
- Link
- Relevant research claim

Do not invent citations or source URLs.

---

## PAGE 4: AI RESEARCH

The research experience should support two reading levels.

### Mode A: Simple View

For beginner investors.

Use easy-to-understand Thai.

Organize the content into:

1. บริษัทนี้ทำอะไร?
2. บริษัทกำลังเติบโตหรือชะลอตัว?
3. อะไรคือโอกาส?
4. อะไรคือความเสี่ยง?
5. มีหลักฐานอะไรสนับสนุน?
6. มีอะไรที่ยังไม่แน่นอน?
7. ควรติดตามอะไรต่อไป?

Avoid unnecessary financial jargon.

If a technical term is necessary, explain it.

### Mode B: Analyst View

For experienced investors.

Include more detailed information:

- Financial performance
- Business model
- Industry analysis
- Competitive positioning
- Growth drivers
- Risks
- Valuation context if supported
- Bull case
- Bear case
- Supporting and contradicting evidence
- Research assumptions

### UI Requirements

Provide a clear toggle between:

"เข้าใจง่าย" and "มุมมองนักวิเคราะห์"

Switching modes should change the presentation of the same underlying research, not invent different conclusions.

Keep the interface readable and structured.

---

## PAGE 5: TRACK RECORD

This page is essential for product credibility.

It should demonstrate how research hypotheses perform over time.

### Main Metrics

Show:

- Total hypotheses
- Resolved hypotheses
- Confirmed
- Weakened
- Invalidated
- Pending

Use the actual available values.

### Historical Performance

Provide:

- Status distribution
- Performance over time if historical data exists
- Industry-level breakdown if available
- Research update history

### Important UX Rule

Do not present pending hypotheses as successful or unsuccessful.

Clearly distinguish:

- Resolved hypotheses
- Unresolved hypotheses

Explain how the accuracy or confirmation rate is calculated.

The existing "7 out of 10" statistic must clearly explain its denominator and scope.

It must never imply that users have a 70% chance of making money.

### Learning from Mistakes

Include a section:

"สมมติฐานที่ไม่เป็นไปตามคาด"

Show invalidated or weakened hypotheses and explain:

- What we initially believed
- What new evidence appeared
- Why the hypothesis changed
- What can be learned from it

This is an important trust-building feature.

---

## PAGE 6: INDUSTRY INSIGHTS

Create an editorial-style research library.

Title:

"Industry Insights"

Subtitle:

"เข้าใจการเปลี่ยนแปลงของอุตสาหกรรมและผลกระทบต่อบริษัทต่าง ๆ"

Provide:

- Search
- Industry filters
- Date filters if supported
- Related companies
- Research status
- Recently updated sorting

Each insight should have:

- Category
- Headline
- Summary
- Main argument
- Supporting evidence
- Risks / counterarguments
- Related companies
- Source references
- Updated date

The page should feel like reading a premium research publication.

---

## PAGE 7: LEARN / INVESTING EDUCATION

Create an approachable learning area for beginners.

This can be implemented if the project has sufficient content and infrastructure.

Suggested sections:

- Investing Basics
- Understanding Financial Statements
- How to Analyze a Company
- Understanding Valuation
- Understanding Business Models
- Risk Management
- Common Investing Mistakes

Use simple language and structured learning cards.

Do not fill this page with placeholder articles.

If educational content is not available yet, build a polished empty state or hide the navigation item until content exists.

---

# 7. DATA VISUALIZATION GUIDELINES

Charts must communicate information, not simply decorate the interface.

Use:

- Clear titles
- Clear units
- Proper date ranges
- Readable axis labels
- Tooltips
- Consistent semantic colors
- Responsive sizing

Avoid:

- Excessive grid lines
- Unnecessary 3D charts
- Decorative donut charts without meaningful information
- Unlabeled percentages
- Fake or randomly generated financial data

For financial charts, always communicate whether data is historical, current, estimated, or unavailable.

---

# 8. UX PRINCIPLES

## Beginner-Friendly UX

A beginner should be able to understand the following without prior financial knowledge:

- What the company does.
- How the company makes money.
- Why investors are interested.
- What could go wrong.
- What evidence supports the research.

Use progressive disclosure.

Show the most important information first and allow users to expand into more technical detail.

## Information Hierarchy

Prioritize:

1. What is this?
2. Why does it matter?
3. What is the evidence?
4. What are the risks?
5. What remains uncertain?

Do not show every metric at the same visual priority.

## Trust & Transparency

- Display updated dates.
- Display source references when available.
- Distinguish facts, opinions, and hypotheses.
- Clearly identify missing or uncertain information.
- Never fabricate data.
- Never imply guaranteed returns.
- Never make unsupported Buy/Sell recommendations.

## Interaction

Every interactive element must work.

Buttons must perform real actions.

Filters must actually filter.

Search must return meaningful results.

Tabs must switch content.

Dropdowns must open and close correctly.

Links must navigate to valid routes.

Avoid decorative controls that do nothing.

---

# 9. RESPONSIVE DESIGN

The website must work beautifully on:

- Desktop: 1440px
- Laptop: 1280px
- Tablet: 768px
- Mobile: 390px
- Small mobile: 360px

### Desktop

- Use whitespace and structured grids.
- Maintain a comfortable reading width.
- Avoid overly wide text paragraphs.
- Keep financial tables readable.

### Tablet

- Adjust grids from 3 columns to 2 columns when appropriate.
- Keep navigation accessible.
- Avoid horizontal overflow.

### Mobile

- Prioritize readability.
- Convert tables into compact cards where appropriate.
- Use touch-friendly controls.
- Keep important actions accessible.
- Avoid tiny typography.
- Avoid horizontal scrolling unless absolutely necessary.

Test all major pages at these viewport sizes.

---

# 10. MOTION & MICRO-INTERACTIONS

Use subtle, purposeful animations.

Examples:

- Smooth hover transitions.
- Button interaction feedback.
- Dropdown transitions.
- Tab transitions.
- Skeleton loading.
- Small chart animations when appropriate.

Animation duration should generally be around 150–250ms.

Avoid:

- Excessive parallax.
- Large bouncing animations.
- Continuous decorative motion.
- Overly dramatic page transitions.

Respect reduced-motion accessibility settings.

---

# 11. TECHNICAL IMPLEMENTATION RULES

This is a redesign of an existing product.

Before writing code:

1. Inspect the complete project structure.
2. Identify the current framework and libraries.
3. Understand routing and page structure.
4. Identify existing data sources and APIs.
5. Identify reusable components.
6. Understand authentication and protected routes.
7. Identify existing functionality that must be preserved.
8. Review the current styling system.

Do not assume the application uses a particular framework without inspecting it.

## Critical Rules

- Preserve existing business logic.
- Preserve existing API integrations.
- Preserve existing authentication.
- Preserve existing database interactions.
- Preserve existing routes unless there is a strong reason to change them.
- Do not break protected pages.
- Do not replace real data with mock data.
- Do not remove working features simply to make the redesign easier.
- Do not hardcode stock prices or financial performance.
- Do not create fake API responses to make the interface look populated.
- Do not expose private or protected data on public pages.

If a feature is not currently implemented, do not pretend that it works.

Build only what the existing architecture and data support.

If a new feature requires backend work, clearly identify the required API or schema changes before implementing fake behavior.

## Code Quality

- Reuse components.
- Keep components maintainable.
- Avoid giant monolithic page components.
- Use consistent naming.
- Keep styling organized.
- Avoid unnecessary dependencies.
- Follow existing project conventions.
- Ensure TypeScript types are correct if the project uses TypeScript.
- Avoid regressions.

---

# 12. DESIGN QUALITY REFERENCES

Use these as quality benchmarks for visual design and UX, not as templates to copy.

- Stripe: typography, whitespace, clarity, and polished interaction.
- Linear: consistency, minimalism, and navigation.
- Notion: approachable information architecture.
- Morningstar: financial information and research credibility.
- Koyfin: financial data presentation.
- Apple: visual hierarchy and simplicity.

The final design should combine the best aspects of these products while maintaining a distinct Tee/Research identity.

Do not copy their branding or layouts directly.

---

# 13. PRIORITY ORDER

Implement the redesign in the following order.

## P0 — Core Experience

Must be completed first.

1. Design system
2. Global navigation
3. Home / Market Overview
4. Explore Stocks
5. Stock Detail
6. Responsive layouts

These are the most visible and important user experiences.

## P1 — Research Experience

1. AI Research
2. Hypothesis Tracker
3. Track Record
4. Industry Insights
5. Research methodology and source transparency

## P2 — Learning & Advanced Features

1. Investing Education
2. Advanced research experience
3. Company comparison, if existing data supports it
4. Enhanced watchlist experience, if supported
5. Additional personalization

Do not spend time implementing P2 features while the P0 experience remains unfinished.

---

# 14. ACCEPTANCE CRITERIA

The task is not complete simply because the website looks different.

The redesign must pass the following requirements.

### Visual Quality

- The website looks like a premium fintech research product.
- All pages follow the same design system.
- Typography is clear and consistent.
- Spacing and alignment are intentional.
- No generic dashboard-template appearance.
- No unnecessary visual clutter.
- Thai and English text render correctly.

### Functionality

- Existing routes still work.
- Existing APIs still work.
- Authentication still works.
- Existing research data remains intact.
- Search and filters work.
- Interactive controls work.
- No broken navigation.
- No fake stock information.

### Responsive Quality

- No horizontal overflow on mobile.
- Tables adapt appropriately.
- Navigation works on mobile.
- Cards and charts resize correctly.
- Content remains readable at 360px width.

### Trust & Accuracy

- All financial values come from real available data.
- All dates are accurate.
- Missing data is represented honestly.
- Research status is clearly communicated.
- The 7-in-10 statistic is explained accurately.
- Investment disclaimers remain visible where appropriate.

### Engineering Quality

- No new console errors.
- No broken imports.
- No build errors.
- No unnecessary dependencies.
- No regression in existing functionality.

---

# 15. EXECUTION INSTRUCTIONS

Work directly in the existing repository.

Do not stop after analyzing the project or writing a plan.

Follow this workflow:

### Step 1 — Audit

Inspect the existing codebase and identify:

- Framework
- Routing
- Components
- Styling
- APIs
- Data models
- Authentication
- Existing pages

### Step 2 — Establish the Design System

Create the foundational design tokens and reusable components.

### Step 3 — Redesign the Core Pages

Start with:

1. Home
2. Explore Stocks
3. Stock Detail

Ensure all three pages look like parts of the same product.

### Step 4 — Extend the Design

Apply the same system to:

- AI Research
- Track Record
- Industry Insights
- Other existing pages

### Step 5 — Responsive QA

Test all important pages at desktop, tablet, and mobile widths.

### Step 6 — Functional QA

Verify that all existing functionality still works.

### Step 7 — Final Polish

Review the entire website as a real user.

Look for:

- Inconsistent spacing
- Misaligned elements
- Poor typography
- Unclear labels
- Excessive cards
- Unnecessary borders
- Empty states
- Broken interactions
- Mobile layout problems

Fix these issues before finishing.

---

# 16. FINAL EXPECTATION

I want the final product to feel like a serious, premium investment research platform that a professional investor would trust, while remaining approachable enough for someone who is just starting to invest.

The design should make users feel:

"I understand what this company does."

"I understand why this research matters."

"I can see the evidence."

"I can understand the risks."

"I trust how this platform evaluates its own hypotheses."

The most important principle:

**Do not design a website that merely displays stock information. Design a product that helps people understand investments.**

**Tagline:**

"Understand first. Decide with evidence."

Start by inspecting the existing codebase, then implement the redesign. Do not just return a proposal.
