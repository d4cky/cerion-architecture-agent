# Pricing: plans, credits and the Vietnamese market

Research date: 30 Sep 2026. Exchange rate: 26,160 ₫ per US$ (Vietcombank selling rate that day).
Every plan number here is editable in the Hub under **Limits**, with no deploy (`tier_limits`, migration 0036).

## 1. What a credit costs us

| Run | Credits | Our model cost |
|---|---|---|
| Draft render | 3 | $0.03 |
| Standard render | 8 | $0.08 |
| Detailed render | 15 | $0.15 |
| Structural lines / depth / Surgical Fill | 5 | $0.05 |
| 4K Enhance | 12 | $0.12 |

- **One credit is about $0.01 of model cost, or about 262 ₫.** That is before QC checks and failed attempts.
- Our cost is fixed in US$, so a Vietnamese price can't be cut below that floor. The only safe way to go cheaper in VND is to sell fewer credits.

## 2. The plans we launched with, and one problem

| Plan | Price | Grant | Worst case for us |
|---|---|---|---|
| Trial | Free | 500 credits once | $5.00 |
| Studio | $19/mo | 600 credits a month + 3 included precision runs a day | $6 + 90 × $0.12 = **$16.80** |

- **The problem is the daily included runs.** Three a day is up to 90 a month. A Studio user who maxes out both costs us $16.80.
- A card processor that is also the seller of record charges about 5% + $0.50. After that fee, a heavy Studio user leaves us about **4%** of the $19.
- The typical case is fine: half the credits and a third of the runs costs about $6.60, a margin of about 58%. The problem is the tail of heavy users.
- **Fix without code:** set Studio's included runs to **1 a day** in the Hub (about 30 a month), and raise its grant to **800 credits** (§4). **Applied on 1 Oct 2026.**

## 3. The Vietnamese market

### Anchors a Vietnamese buyer already knows (per month)

| Product | Price | Note |
|---|---|---|
| Spotify Premium | 65,000 ₫ | |
| YouTube Premium | 79,000 ₫ | 49,000 ₫ for students |
| Google AI Plus | 122,000 ₫ | |
| ChatGPT Go | 132,000 ₫ | 120,000 ₫ + 10% VAT |
| Canva Pro | 150,000 ₫ | 1.3M ₫ a year; takes MoMo, ZaloPay and ShopeePay |
| Google AI Pro | 489,000 ₫ | about the US $19.99 |
| **One outsourced 3D render view** | **200,000–350,000 ₫** | 1–1.5M ₫ for a full façade |

### Competitors (₫ at 26,160 per $)

| Tool | Entry price | Notes |
|---|---|---|
| LookX AI | $20/mo (≈523k ₫); $199/yr | Unlimited generations plus 580 points; team plan $269/mo for 5 seats |
| mnml.ai | $29 (≈759k ₫) / $49 / $119 | 1,000 / 3,000 / 10,000 credits; credit-based like us |
| Veras | $29–59/mo | Plug-in for Revit, SketchUp and Rhino |
| ArkoAI | ≈$30 personal, $139 studio | |
| Rendero | $19 / $39 | |
| airender.vn (local) | Pay per image | Credit top-ups by bank transfer; free sign-up credits; no public price table |
| Classic render licences | 12–35M ₫ a year | Enscape, Lumion Pro, V-Ray, Corona |

### Who pays

- **Salaries:** a Vietnamese architect earns about **15M ₫ a month** at the median. New graduates earn 7–10M ₫.
  - A $19 plan is about 3.3% of a median salary. For a US architect, $19 is about 0.25%.
- **The solo buyer is price-sensitive, and the firm is not.** A firm already pays 200–350k ₫ for each outsourced view.
- **Sharing and piracy are still normal, but falling.** Surveys put cracked or shared use at 30–40%, down from about 80% five years ago.
  - Credits make sharing harmless to us: sharing a plan only splits its credits.

### How they pay

- **VietQR bank transfer is the default.** It is free, instant and works with every bank app.
- **Card billing is not an option for a Vietnamese business:** Stripe doesn't onboard businesses registered in Vietnam. Since 25 Aug 2026, foreign sellers on Stripe can accept MoMo.
- **payOS is the cheapest VietQR gateway.** Since 23 Jan 2026 it is free for individuals and household businesses: no setup fee and no per-transaction fee, a webhook on payment, and sign-up needs only a national ID (CCCD). SePay is an alternative.
- **VietQR has no auto-renew,** so a Vietnamese "subscription" is a **prepaid month or year** with renewal reminders.
- **Paying by VietQR needs a Vietnamese bank account.** That fences the VND prices off from VPN bargain-hunters for free.

### Tax (check with an accountant before launch)

- **Household business:** from 1 Jan 2026, one with up to **200M ₫ a year** of revenue owes no VAT or personal income tax. That covers about 33 Studio users paying for a full year.
- **Software VAT:** software products and services get favourable VAT treatment. Sources disagree on whether that is 0% or "not subject", and on whether an AI render service counts as software.
- **Foreign competitors** have charged Vietnamese buyers 10% VAT since 1 Jul 2025 (for example, ChatGPT Go's 120k + 12k). A local seller has that edge.

## 4. Recommendation

**Keep credits; one Studio plan priced the same in both markets; add two cheaper Vietnamese tiers.** Prices include tax.

| Plan | Vietnam | International | Credits | Included precision runs | Worst case for us | Margin, worst → typical¹ |
|---|---|---|---|---|---|---|
| Trial | Free | Free | 500 once for hand-approved waitlist users; **200** once signups open | none | $5 → $2 | — |
| **Sinh viên** (Student) | **99,000 ₫/mo** | — | 200/mo | none | 52k ₫ | 47% → 74% |
| **Cá nhân** (Solo) | **199,000 ₫/mo** | $9/mo | 300/mo | none | 79k ₫ | 60% → 80% |
| **Studio** | **499,000 ₫/mo** | $19/mo | **800/mo** | **1/day** | 303k ₫ ($11.60) | 39% → 70% (VN); 31% → 62% (intl, after fees) |
| Top-up pack | 100,000 ₫ | $4 | 150, never expire | — | 39k ₫ | 61% → — |
| Annual | 10 months' price for 12 | same | same | same | | |

¹ "Typical" assumes half the credits and half the included runs are used.

### Why these numbers

- **Studio at 499,000 ₫** sits next to Google AI Pro (489,000 ₫), the "serious AI" anchor. It is below LookX (about 523k ₫) and well below mnml.ai (about 759k ₫).
  - The pitch: **the price of two outsourced render views buys a month of renders.**
- **Solo at 199,000 ₫** is where most solo architects and freelancers will land. It is one outsourced view, or 1.3% of a median salary, and close to Canva Pro and ChatGPT Go.
- **Student at 99,000 ₫**, verified by a `.edu.vn` email address.
  - About 300 architecture students a year enter each of the big schools (the architecture universities in Hà Nội and TP.HCM, the civil-engineering university in Hà Nội, the architecture university in Đà Nẵng, and others).
  - They become next year's Solo and Studio buyers.
- **Top-ups** fit how local tools already sell (pay per image by bank transfer). A top-up costs more per credit (667 ₫) than Solo (663 ₫) or Studio (624 ₫), so subscribing stays the better deal.
- **Internationally,** $19 is already under LookX ($20), mnml.ai ($29) and Veras ($29+). Leave it there until there's demand data.

### Team (for firms): yes, but sell it before building it

**Recommendation:** list a Team plan now, and ask about it on the waitlist (done: it's one of the
launch-plan answers). Build seats only once enough answers say "Team" and "my firm would pay".

| | Vietnam | International |
|---|---|---|
| Price | **499,000 ₫ per seat a month**, 3 seats minimum (1.5M ₫) | $19 per seat a month, 3 seats minimum |
| Credits | 800 per seat, **pooled** so heavy and light users even out | same |
| Included precision runs | 1 a day per seat | same |
| Worst case for us | about 303k ₫ per seat (39% margin); a pooled team rarely maxes every seat | about $11.60 per seat (about 33% margin after fees) |

**Why a firm pays for Team instead of three Studio accounts:**
- One invoice. Vietnamese firms expense software against a VAT e-invoice (*hóa đơn điện tử*). A
  household business can't issue those easily, so selling Team to firms means trading as a company.
- Pooled credits, and a shared project library with roles. Collaborate and comments already exist;
  Team adds the seats and the bill around them.
- An admin who adds and removes people, and sees usage per person (the ledger already has it).

**Why not cheaper per seat:** competitors charge firms more, not less: LookX's team plan is $269 a
month for 5 seats (about $54 each), and ArkoAI's studio plan is $139. A discount for 10+ seats can
come later.

**What it takes to build:** an `orgs` table (owner, seats, plan) with membership, a credit pool
counted per org instead of per user, seat invites (reusing collaborate's invite-by-email), and the
billing from §5. That is about a week of work after billing exists. It isn't worth building before
billing.

### Founding members (waitlist-first)

- **Offer:** the first 100 people approved from the waitlist get **Studio at 399,000 ₫/mo, locked for 12 months** (20% off).
  - Worst-case margin is still about 24%; typical is about 62%.
- **Ask one question at waitlist sign-up:** "Which plan would you choose at launch: 99k / 199k / 499k / not sure — and who pays, you or your firm?"
  - That is real willingness-to-pay data before any billing is built.

## 5. Build order (when billing starts)

1. **Hub:** set Studio to 800 credits and 1 included run a day.
   - Add the `student` and `solo` tiers. This needs a small migration: `user_tier` is an enum.
2. **payOS checkout:** a VietQR checkout for a prepaid month or year, and for top-ups.
   - The webhook sets `profiles.tier` and a `paid_until` date.
   - Send reminders 3 days before expiry, then fall back to the trial state once the pass ends.
3. **Top-ups:** a credit pack that never expires. This needs a `credit_grants` table, so purchased credits sit alongside the plan's grant.
4. **International:** a seller-of-record card checkout (Polar, Paddle or Lemon Squeezy at about 5% + $0.50; Dodo at about 4% + $0.40).
   - Check that the provider pays out to a Vietnamese bank first.

## Sources

- ChatGPT Go in Vietnam: [VnExpress International](https://e.vnexpress.net/news/tech/tech-news/openai-s-most-affordable-chatgpt-plan-now-available-in-vietnam-4949761.html), [vietnam.vn](https://www.vietnam.vn/en/openai-ban-goi-chatgpt-go-chi-132-000-dong-tai-viet-nam)
- Google AI plans in VND: [VnExpress](https://vnexpress.net/google-ra-goi-ai-gia-re-tai-viet-nam-4943261.html), [FPT Shop](https://fptshop.com.vn/tin-tuc/danh-gia/bang-gia-gemini-187678)
- Canva Pro in VND: [Vietstock](https://vietstock.vn/2026/08/canva-pro-2026-tinh-nang-bang-gia-va-cach-nang-cap-tiet-kiem-tai-viet-nam-4511-1477926.htm)
- Spotify, YouTube and Netflix: [Spotify VN](https://www.spotify.com/vn-vi/premium/), [bestapp.vn](https://bestapp.vn/blog/gia-youtube-premium), [finhay](https://www.finhay.com.vn/cac-goi-netflix)
- Architect salaries: [TopCV](https://www.topcv.vn/tra-cuu-muc-luong-tai-viet-nam/kien-truc-su), [JobsGO](https://jobsgo.vn/muc-luong-kien-truc-su.html)
- Outsourced render prices: [dichvudanhvanban.com](https://dichvudanhvanban.com/bao-gia-ve-phoi-canh-3d-tai-tp-hcm-gia-re-dich-vu-nhanh-chong-ho-tro-truc-tuyen-848), [vLance](https://www.vlance.vn/goi-dich-vu/phoi-canh-3d)
- Competitors: [mnml.ai pricing](https://mnml.ai/pricing), [LookX pricing](https://www.lookx.ai/price.html), [Gendo round-up](https://gendo.ai/blog/top-10-ai-rendering-software-architects-2026), [nguyencongpc.vn licence costs](https://nguyencongpc.vn/chi-phi-phan-mem-ban-quyen-nganh-kien-truc-noi-that-2026-dau-tu-bao-nhieu-la-du), [airender.vn](https://airender.vn/)
- Payments:
  - [payOS free plan](https://payos.vn/cong-thanh-toan-mien-phi-2026/), [SePay](https://developer.sepay.vn/en/cong-thanh-toan/gioi-thieu)
  - [Stripe and MoMo](https://docs.stripe.com/payments/momo?locale=en-GB), [Stripe in Vietnam](https://borderpaid.com/stripe-shopify-payments-vietnam/)
  - [Seller-of-record fees](https://www.buildmvpfast.com/blog/lemon-squeezy-vs-polar-paddle-merchant-of-record-2026)
- Tax: [EY on the foreign-supplier VAT rise](https://www.ey.com/en_gl/technical/tax-alerts/vietnam-introduces-new-and-amended-tax-laws-on-foreign-suppliers-conducting-business-through-e-commerce-and-digital-platforms), [VAT Law 48/2024/QH15](https://thuvienphapluat.vn/van-ban/Thue-Phi-Le-Phi/Luat-Thue-gia-tri-gia-tang-2024-so-48-2024-QH15-556390.aspx), [MISA summary](https://sme.misa.vn/344875/luat-thue-gtgt-so-48-2024-qh15/)
- Piracy and sharing: [VnExpress International](https://e.vnexpress.net/news/tech/vietnam-innovation/vietnamese-turning-away-from-pirated-software-shared-accounts-5076552.html)
- Exchange rate: [Vietnambiz, Vietcombank 30/9](https://vietnambiz.vn/ty-gia-vietcombank.html)
