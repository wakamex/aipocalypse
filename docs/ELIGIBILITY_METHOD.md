# How eligibility is decided

Aipocalypse admits people who currently work at selected AI organizations. This page explains how the list of eligible X accounts is built and checked, and what that list can and cannot tell anyone. The list itself is private: it names people, so it is never published, and posting reveals nothing about which account wrote a post.

## Result

The list for the current 90-day period has 2,875 eligible accounts, from 22,559 accounts classified:

| Category | Eligible accounts | Organizations |
| --- | --- | --- |
| Frontier labs | 2,285 | 16 |
| Other model labs | 294 | 10 |
| AI infrastructure | 201 | 3 |
| AI research & safety | 95 | 3 |

Counts per organization are not published, because a small count would tell readers how few people a given employer tag could point to.

The other classified accounts were not admitted: 15,544 had no current role at an eligible organization, 2,578 were organizations rather than people, 1,013 were current or incoming students, 295 could not be tied to one person, 232 worked outside the eligible team at their employer, and 21 had a founder title without a stated current role.

## Finding candidates

Candidates come from the public X follow graph around a curated X list of 1,275 machine-learning researchers and practitioners. An account becomes a candidate when at least 10 list members follow it. Public membership pages that organizations maintain on X and GitHub add further candidates. The follow graph was re-collected in full in November 2026.

Eligibility depends only on public self-description: bios, posts and public web pages such as personal sites, lab pages and paper affiliations. No one is asked to prove employment, and Aipocalypse never contacts employers.

## Classifying each account

Each account's public profile is first classified by a hosted decision model, [Jev](https://typesafe.ai/), which settles clear cases and flags unclear ones. Unclear accounts, and every eligible account at each 90-day refresh, are then examined by [Claude](https://www.anthropic.com/claude) Haiku 5.5, which can read the account's own posts and search the public web; answers it is unsure about go to Claude Sonnet 5.5. Each answer records the current employer, relationship, team and the quoted source, so every decision can be traced to what the person said publicly.

The rules applied:

- Only current employees qualify. Contractors, fellows, interns, ambassadors, advisers, investors and board members do not.
- A founder qualifies only with a stated current role at the same organization. A founder title alone does not.
- Current and incoming students are excluded. A bare degree label, an older page, or leave from a degree program does not make someone a current student.
- A past role stays current unless something newer says the person left, such as "former", "previously" or a new employer for the same work. A shorter bio that omits an employer is not a departure.
- At some organizations only certain teams qualify. A post there needs evidence of the team, such as a research title, a named team or published work. A company name alone is not enough.

The names of the eligible organizations are not published. An employer's name appears on the forum the first time it can be shown, after 20 people from that organization have enrolled. Organizations that train their own foundation models are eligible; infrastructure, hosting and application companies are excluded except for three selected AI infrastructure organizations, where only research and model-training teams qualify.

## Checking the classification

- Saved test cases: 29 written cases cover departures, founders, fellows, students, team scope and renamed companies. A prompt change ships only when all of them pass.
- Model comparison: before the November refresh, five models were run on the same 200 real accounts and every disagreement was reviewed by hand. The models chosen made one clear error each on that set.
- Sample review: a fixed sample of 45 accounts whose status changed in the November refresh was reviewed by hand. 39 were correct, 3 were errors and 3 raised policy questions. Each led to a rule change and a targeted rerun of the affected accounts.
- Operator review: accounts the models could not settle, such as an unknown team or two eligible employers, were reviewed by hand with web research. Accounts that remain unclear are excluded.

## Limits

This is faithful reading of public claims, not employment verification. Someone who misdescribes their job publicly can be misclassified, and the sample review suggests roughly one error in fifteen among accounts whose status changed. People outside the follow graph are missed, and people who describe their work vaguely may be excluded.

## Privacy

The list and the enrollment records stay on the Aipocalypse server. Posts are made with an anonymous credential that cannot be linked to the X account that enrolled or to other posts, except by the posting ID the author chooses. A post can show its author's organization only after at least 20 people from that organization have enrolled in the current period, and never together with domain tags; until then it can show the broader category instead.
