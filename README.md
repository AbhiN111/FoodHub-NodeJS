# FoodHub

FoodHub is a local food ordering and surplus food donation application. A customer can order a meal, a restaurant can manage the menu and fulfil orders, and an approved NGO can collect a donation. An administrator reviews organisations and monitors activity.

This version migrates the backend from PHP and MySQL to **Node.js, Express and PostgreSQL**. The frontend uses HTML, CSS and browser JavaScript. It runs locally with no PHP server, MySQL import, frontend build step or payment provider. The database includes a fictional Pune catalog for testing.

## Run with your working FoodHub database

If you already completed Phase 8, use the same PostgreSQL database. Leave the old project in place. Stop any running FoodHub servers with Ctrl+C and keep the PostgreSQL service running. Extract the ZIP into a separate folder and open the folder containing package.json in VS Code.

Open **Terminal → New Terminal → Command Prompt**. If your earlier folder is in Downloads, run each line separately from the new folder.

```bat
copy /-Y "%USERPROFILE%\Downloads\FoodHub-Step1\FoodHub-Step1\.env" .env
npm ci
npm test
npm start
```

If a local .env is already present, keep it. If the old project is elsewhere, copy its .env into the new project root using File Explorer. It contains your database credentials. Keep it private. No earlier setup scripts are needed.

The two folders now use the same records. Saving, deleting or approving something in either copy affects the shared database. The old folder is a code backup only. Use pgAdmin's database backup feature if you also need an independent data backup.

## First run on a new computer

Use Node.js 24 with npm and PostgreSQL 15. The project uses the Node --env-file option. Internet access is needed for the initial npm package installation.

1. In pgAdmin connect as a database administrator. Under Login/Group Roles create a login named foodhub_app with a private password. Enable Can login and leave superuser privileges off.
2. Create a database named foodhub_step1 owned by foodhub_app. If that name is already in use, inspect the existing database before continuing.
3. In the directory with package.json run the following.

```bat
npm ci
copy .env.example .env
```

4. Edit .env in VS Code. Replace the password placeholder with the password of the foodhub_app database login. Check the PostgreSQL host and port. Keep .env outside public.
5. Run these commands one at a time.

```bat
npm run db:setup
npm test
npm start
```

The setup command creates the foodhub_demo schema inside an existing database. It creates 12 tables and seeds three restaurants, nine dishes and three coupon codes. If the schema exists, the command checks its structure and leaves the existing rows in place. It stops on missing required columns. No database dump is included.

## Open the application

Keep the terminal running and use 127.0.0.1 consistently in the browser.

| Screen | Local address |
| --- | --- |
| Restaurants and menus | http://127.0.0.1:3000/ |
| Account and registration | http://127.0.0.1:3000/account |
| Customer dashboard | http://127.0.0.1:3000/customer |
| Order history | http://127.0.0.1:3000/order |
| Restaurant dashboard | http://127.0.0.1:3000/restaurant |
| Donate food | http://127.0.0.1:3000/donate |
| NGO dashboard | http://127.0.0.1:3000/ngo |
| Admin dashboard | http://127.0.0.1:3001/admin |

**Later starts** only require PostgreSQL and npm start. Ctrl+C stops both web servers. Restarting signs you out with the default session settings. Your records stay in PostgreSQL.

## Try the main workflows

1. On an empty database, open the admin page and create the first administrator using the temporary setup code printed in the terminal. It expires after 10 minutes. Keep this code private. If an administrator already exists, use the existing admin credentials.
2. On the account page choose Customer, Restaurant or NGO, then Create account. Use fictional details. The default local mode prints the six-digit verification code in the terminal. Enter it in the same browser session within ten minutes. Each restaurant and NGO needs admin approval after verification.
3. The sample restaurants are for catalog testing. To manage the order from both sides, register and approve a restaurant you control. Add a category and a dish. Use an Incognito window for the other account.
4. As a customer, save an address, search the catalog, add to your basket and review the total. The server checks the current prices and coupon before saving the order. The final Place order button creates a local cash-on-delivery record. There is no online payment processing.
5. As the restaurant, confirm an order, start preparing it, send it for delivery and mark it delivered. Only delivered orders contribute to spending and sales.
6. As a customer or restaurant, offer food for a future pickup. Choose an approved NGO in the same city or automatic assignment. Automatic assignment picks a matching NGO with the fewest open requests, breaking ties by ID. No GPS or live distance calculation is used.
7. As the NGO, accept the assigned donation, mark it picked up, then mark it completed. Refresh the donor's history to see the update. The demo allows early handoffs after a warning. No external organisation is contacted.

Saved restaurants stay in local browser storage, separated by account. Basket quantities stay in the current browser tab per customer and restaurant. Login sessions use PostgreSQL. Menu edits leave the original order item names, prices and delivery address intact.

## Project layout

| Path | Purpose |
| --- | --- |
| start.js | Starts the storefront and administration servers on loopback |
| db.js, database/ | Connection pool, schema, bootstrap and compatibility checks |
| auth/ | Registration, OTP, sign-in, password reset and session management |
| catalog.js, public/ | Public catalog API, homepage, search, images and menu basket |
| customer/ | Dashboard, recent orders and profile updates |
| restaurant/ | Menu management, checkout, pricing and order statuses |
| donation/ | Donation requests, NGO matching and pickup transitions |
| admin/ | Separate admin application, approvals and review history |
| tests/ | Read-only checks for the configured database and HTTP routes |

## Checks and troubleshooting

Run npm test from the project root. It starts temporary loopback listeners and checks schema compatibility, public assets, catalog counts, images, menu IDs, session requirements and saved purchase totals. It makes no sample purchases or account registrations. See [Manual checks](docs/TESTING.md) for browser scenarios.

| Symptom | Action |
| --- | --- |
| No package.json | Open the extracted directory that contains start.js and package.json. |
| Password authentication failed | Verify the foodhub_app login and .env password in private. |
| Connection refused on the database port | Check postgresql-x64-15 in Windows Services and PGPORT in .env. |
| A web port is busy | Stop the earlier FoodHub server. One terminal can run both ports with npm start. |
| Missing foodhub_demo columns | Check the database name. Use setup for a new database only. Keep any partial older schema for inspection. |
| Donation button disabled | Check that the NGO is verified, approved and registered in the pickup city. |
| Old page still visible | Press Ctrl+F5 once after switching project folders. |

## Scope and sharing

This is a local demonstration with terminal OTPs, loopback HTTP, in-memory challenges and cash-on-delivery simulation. Do not expose either listener publicly. For a hosted release, configure HTTPS and secure cookies, production secrets, durable verification and rate limits, a mail provider, upload validation and operational monitoring. Assess privacy policies and image usage rights before publishing.

Keep .env, setup codes, OTPs, real contact details, logs, database exports and node_modules out of Git. Commit package-lock.json for reproducible installs. Review [the project checklist](docs/GITHUB.md) before sharing.
