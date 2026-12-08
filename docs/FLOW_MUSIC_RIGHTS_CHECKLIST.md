# Google Flow Music — rights and evidence checklist for Port Meridien
Research date: 15 November 2026. This refers specifically to **Google Flow Music**, not older MusicFX or Google Flow video alone. No project music ownership or generation account was inspected here.

## Update, 8 December 2026: the five current songs

**The songs.** All five songs in `audio/` were replaced on 7 December 2026. Jo Yee generated them with Google Flow Music under a **Google AI Pro** plan, which includes Flow Music **Plus** (`docs/ASSET_INVENTORY.md` lists each file and its hash). The AI Pro benefits page lists **commercial use rights** for Flow Music Plus. The questions below are still open for these songs.

**Further research.** Gemini (web) did this research on 8 December 2026. Nobody on the project has checked it, so confirm each point at the linked source before relying on it.
- **Which terms apply:**
  - the Google Terms of Service, which took in the generative AI terms on 22 May 2024 (the separate Generative AI Additional Terms no longer apply);
  - the **Google One Additional Terms of Service**, for the AI Pro subscription;
  - the Generative AI Prohibited Use Policy.
  No separate Flow Music terms were found. Signing in to Flow Music asks you to accept Google's Terms of Service.
- **Scope:** no Google page spells out whether "commercial use rights" covers music in a free game, in a paid game or in trailers. Unofficial commentary says it isn't a transferable licence. It also mentions a March 2026 lawsuit over the training data of Lyria, the model behind Flow Music. Both points are unconfirmed.
- **Licence back:** Google doesn't claim ownership of generated content. Content kept or shared on Google services still gives Google a licence to host it and to run and improve its services. Flow Music can set a song to **Only me** and turn **Allow community remix** off.
- **Watermark:** Google says every Lyria recording carries an inaudible **SynthID** watermark, designed to survive MP3 compression.
- **Disclosure:** Google's terms forbid misleading people into thinking AI-generated content was made by a person. No required credit wording was found. Each storefront has its own rules, such as Steam's AI disclosure, itch.io's and YouTube's.

### Release-day checklist (the owner)
- [ ] Keep the **original, unedited Flow Music downloads** of all five songs. The game ships trimmed, re-encoded copies.
- [ ] In Flow Music, set each song to **Only me** and turn **Allow community remix** off.
- [ ] Screenshot each song's page in Flow Music, with its prompt, creation date and download date.
- [ ] Save dated PDFs of these pages, on release day and as close to 7 December 2026 as possible:
  - the Google Terms of Service;
  - the Google One Additional Terms;
  - the Google AI Pro benefits page showing "Commercial use rights";
  - the Prohibited Use Policy.
- [ ] Save the Google One invoices showing AI Pro was active on 7 December 2026 and on release day.
- [ ] Credit the music honestly as made with Google Flow Music (AI-generated), in the game's credits and on any store page.
- [ ] Before selling the game, ask Google support whether the commercial use rights cover music inside a paid downloadable game and its trailers (gate 2 below).

## What the official documentation supports
- Google’s official **Google AI Plus benefits** page explicitly says Flow Music’s **Starter** benefit includes **“Commercial use rights.”** Its separate **Google AI Pro** benefits page likewise states Flow Music **Plus** includes commercial use rights, and **Google AI Ultra** documents commercial use for the Member tier. **An AI Plus subscription is not automatically disqualified.** Nevertheless, current plan wording alone does **not** prove that each of Port Meridien's earlier `audio/*.mp3` tracks (replaced on 7 December 2026: see the update above) was generated during eligibility, nor settle all scope, third-party input, copyright or resale questions.
- Google's Flow Music onboarding pages discuss Free, Starter, Plus and Member access. I could not establish an equally explicit, universal commercial licence for **Free** generations from the reviewed Google sources. Do not assume every tier has the same rights.
- The broader Google Flow help says Google does not claim ownership of original output. **No-ownership-claim is not equivalent to an exclusive copyright assignment or a guarantee against similarities to protected recordings.** General terms, account plan terms, third-party rights and applicable law still matter.

## Evidence packet for **each track**
| Field | Record required |
|---|---|
| Asset identity | Exact shipped filename, SHA-256 hash, audio duration, release/version and any later edits |
| Source | Google Flow Music project/song URL or stable identifier; screenshot/export of song detail and generation date/time |
| Input provenance | Original prompt, lyrics, stems, audio reference/upload and any generated revisions; permission/license for each uploaded source |
| Model and plan | Model/version (if displayed), account subscription plan at generation and download, invoices/receipts showing eligible plan, date/time of eligibility |
| Licence | Saved PDF/screenshot of Flow Music's applicable commercial-use wording and linked Google TOS on generation date and intended release date; URLs and version/effective dates |
| Edits and contribution | DAW session or edit log, custom lyrics/melody/instrumentation, human arrangement, collaborator permissions and rights |
| Distribution | Intended use: in-game background audio, storefront trailer, paid download, streaming/upload, redistribution of isolated music/stems; check if terms distinguish these |
| Conflict checks | Similarity check against identifiable songs/melodies and third-party copyrighted input; any takedown/claim history |
| Sign-off | Reviewer, review date, evidence folder path and **approved/not approved/needs clarification** status |

## Commercial shipping gate
1. Identify who generated each track, using which plan and what date. If unknown, **do not claim a licence from current plan benefits for that historical file**.
2. Save the applicable terms and subscription entitlement evidence. Ask Google product support to clarify any ambiguous scope, especially whether embedding in a downloadable paid browser/desktop game is covered by the claimed commercial rights.
3. Confirm uploaded references and lyrics are original or licensed. Replace any track with unclear ownership/source rather than relying on a generic AI-output claim.
4. Keep a soundtrack manifest separate from the code/asset inventory; record hashes of the actual shipped MP3 files.
5. Keep the required AI disclosure evidence for Steam's content survey (if using Steam), and avoid claiming automatic copyright exclusivity over purely generated music.

**Outcome:** Google AI Plus (Flow Music Starter), AI Pro (Flow Music Plus) and AI Ultra (Flow Music Member) benefits pages each explicitly list **commercial use rights**. Port Meridien's **actual songs remain unverified**: determine the plan and applicable licence on each generation date, preserve evidence and inspect third-party inputs before a commercial release. Do **not** assert that an AI Plus-generated track cannot be sold solely because the plan is Plus.

## Official source URLs
- Google AI Plus benefits: https://support.google.com/googleone/answer/16882689?hl=en
- Google AI Pro benefits: https://support.google.com/googleone/answer/14534406?hl=en
- Google AI Ultra benefits: https://support.google.com/googleone/answer/16286513?hl=en
- Google Flow Music start page: https://support.google.com/flow/answer/17083868
- Google Flow help on output rights: https://support.google.com/flow/answer/16353333
- Google general Terms of Service: https://policies.google.com/terms
- Google Generative AI Prohibited Use Policy: https://policies.google.com/terms/generative-ai/use-policy
- Google One Additional Terms of Service: https://one.google.com/terms-of-service
- Flow Music, create and manage songs (visibility, community remix): https://support.google.com/flow/answer/17084348
- Flow Music, credits and subscription plans: https://support.google.com/flow/answer/17083870
- SynthID: https://deepmind.google/models/synthid/

Do not mistake an official plan-level permission for a licence to external material supplied as a generation reference.
