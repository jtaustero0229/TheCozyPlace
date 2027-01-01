# HomeStay

Records homestay income and expenses per room, splits partner room income, and reports by room, month and year. Built with Next.js, hosted on Vercel, with Supabase for the database and logins.

## Rules

- The 40/60 split is worked out on the final payout, and only for rooms tagged as partner.
- Expenses come off owned rooms. In partner rooms they are listed only and reduce neither share.
- Utilities are charged per night at the amount set on the room. A saved booking keeps its own amount.
- Two bookings can't share a night in the same room. Check-in is 2 PM and check-out 12 noon, so same-day turnover is allowed.
- A change of tag or split starts from a chosen month. Earlier months keep the old one.
- Managers can record and edit. The viewer can only read, and only partner rooms, including just their part of a shared bill. The database enforces this, not only the screens.

## Calendar

Shows stays, payouts and expenses by day, week, month or year. Each room has its own colour, picked on the room, and bars read as room, source and guest name.

## First setup

1. **Supabase:** create a project. In the SQL Editor, run each file in `supabase/migrations`, oldest first.
2. **People:** under Authentication, turn off new sign-ups. Then add the three people as users, each with an email and a first password.
3. **Access:** open `supabase/first-setup.sql`, replace the three email addresses, and run it in the SQL Editor. It adds the roles and the seven rooms, and lists three people when it worked.
4. **Vercel:** import this repository and add the two settings named in `.env.example`.
5. Sign in, and have each person choose their own password with "Change password" at the bottom of the page.

Before entering real records, move Supabase to a plan with automatic backups.

## Working on it

```
cp .env.example .env.local   # then fill it in
npm install
npm run dev
npm test                     # money rules, and the database access rules
npm run typecheck
```

`npm test` runs the real migration in a throwaway database, so it needs no Supabase project.
