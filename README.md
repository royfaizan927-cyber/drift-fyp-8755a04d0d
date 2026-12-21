# Drift · Vercel and Neon edition

Personal university demonstration. All vehicles and prices are examples. The public site uses simulated payments. Do not collect genuine customer or payment information. Vercel Hobby is for personal, noncommercial use. Review provider quotas before sharing widely.

## First deployment

1. Create a free Neon project at https://console.neon.tech with a fresh, empty database. Select Connect, enable pooling and copy only the URL starting with postgresql://. Do not share it in chat or commit it.
2. Have a GitHub account and a Vercel Hobby account ready. The team slug is the part of the dashboard URL after vercel.com/ for your personal team. Keep the original ZIP in Downloads. Use the PowerShell block supplied with the download.
3. The command reads Deploy.ps1 into memory. It uses Windows Package Manager to install missing Git, GitHub CLI and Node.js, then installs the pinned Vercel CLI in a temporary directory. Use Node 24 if installing manually. Browser sign-in may be requested by GitHub and Vercel. Select the intended accounts. Enter the Hobby team's slug, the pooled URL and a unique admin password. The URL and password prompts hide your input.
4. Source is streamed to a new Git repository with git fast-import. Git creates a temporary checkout. The script creates a new private GitHub repository and a separate Vercel project with matching random names. No existing repository or project is overwritten. Vercel receives the secrets through stdin. GitHub receives the application source and example configuration only. The bootstrap script itself is omitted from the Git commit.
5. The first API call initializes tables in the public schema of your empty database under a transaction lock. Existing accounts and bookings from the Docker or SQLite project are not imported. The script checks the default public URL, /api/v1/health and the car catalog, then opens the site. Keep the printed GitHub and Vercel URLs. The public site can run while the laptop is off, subject to plan limits and service availability.
6. Open /#admin on the verified domain. The email is admin@drift.local. Use the password entered on first setup. Save it in a password manager. The administrator is inserted only once. Changing ADMIN_PASSWORD later does not overwrite the stored hash.

## Troubleshooting and updates

- If sign-in fails, ensure you selected the correct accounts. The GitHub account needs permission to create and push private repositories. The Vercel account needs permission to create projects on the chosen team.
- If a command fails after publication starts, the terminal identifies the working folder. Keep the GitHub project and use the Vercel dashboard's Logs and Settings. Inspect Domains if the URL was given a suffix. Check DATABASE_URL, ADMIN_PASSWORD, JWT_SECRET, DRIFT_DEMO=1 and TRUST_PROXY=1 in production, then redeploy. A fresh run creates new projects. Use the same original admin password if reusing an initialized Neon database.
- Pushes after the first deployment are independent of Vercel. For automatic redeployment, open the existing Vercel project, Settings → Git, and connect the matching private repository. Alternatively clone the repository, run vercel link in its root and select the existing project, then vercel deploy --prod. Only configure production to use this database.
- The demo sends no email by default. SMTP_URL and MAIL_FROM are optional. Online card checkout is disabled. Keep test mode on for this edition. A commercial rollout requires separate hosting terms, payment and mail verification, operational monitoring and privacy review.
- Remove demo projects through their provider dashboards if you finish using them. Export data before removing any database.

## Engineering notes

Node 24 serves the Express application. React and Tailwind build with npm ci and npm run build. Vercel serves public/ assets. Neon Postgres stores the car catalog, user accounts, calendar, bookings, payments, reviews, browsing activity, audit history and uploaded JPEG/PNG files. Photos are limited to 3 MB each and 4 MB per request. Small photos conserve database space. Sample photos and licence notices are bundled.

The JavaScript runtime calculates collaborative recommendations and dynamic rates. An exported 64-tree Isolation Forest runs in Node. The training data is synthetic. Anomalies and booking velocity contribute to staff review. The Python reference implementation and export tool are in ai/ and excluded from deployment. No separate Python host is required.

For isolated testing, set TEST_DATABASE_URL to a new disposable local Postgres database and run npm test. The tests create fixture accounts and records, so never target a deployed database. Run node --test model.test.mjs for the independent model checks. For development, set DATABASE_URL, ADMIN_PASSWORD and JWT_SECRET in your shell before npm start. Never use test credentials on a public site.
