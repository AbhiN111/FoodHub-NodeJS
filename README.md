# FoodHub

**Food ordering and surplus food donations in Pune**

FoodHub connects customers, restaurants and local NGOs. Customers can order meals and track delivery. When a restaurant or customer has food to share, they can arrange a pickup with a verified, approved NGO in the same city.

The project moves a PHP and MySQL application to **Node.js, Express and PostgreSQL**. The interface uses HTML, CSS and vanilla JavaScript. One command starts the main site and a separate admin dashboard.

[Screenshots](#screenshots) · [Local setup](#local-setup) · [Demo walkthrough](#demo-walkthrough) · [Tests](#tests) · [Code guide](#code-guide)

![FoodHub homepage with search, cuisine filters and three Pune restaurants](docs/screenshots/explore.png)

## Screenshots

Open a section to see the full screens. These examples use fictional accounts and orders in a local demo database.

<details>
<summary><strong>Customer · Choose dishes and review a bill</strong></summary>

The Dum House menu shows prices and dietary labels for each dish.

![Dum House menu with chicken, mutton and vegetarian biryani](docs/screenshots/menu.png)

A customer selects two dishes and enters `FEAST20`. The ₹84 discount brings the total to ₹376 including delivery.

![Checkout showing the two selected dishes, coupon and final total](docs/screenshots/checkout.png)

</details>

<details>
<summary><strong>Restaurant · Manage the menu and monitor orders</strong></summary>

The restaurant can change availability, edit dishes and check active orders in one place.

![Restaurant dashboard with three available dishes and one active order](docs/screenshots/restaurant.png)

</details>

<details>
<summary><strong>NGO · Review a food pickup</strong></summary>

The NGO can check the estimated servings, pickup location and collection time before accepting a request.

![NGO dashboard with a pending donation of 15 meal boxes and 10 previously completed servings](docs/screenshots/ngo.png)

</details>

<details>
<summary><strong>Administrator · Review partner applications</strong></summary>

The administrator can filter applications and review each restaurant or NGO before granting access.

![Admin dashboard with an NGO and a restaurant awaiting review](docs/screenshots/admin.png)

</details>

## What each user can do

| Role | Main actions |
| --- | --- |
| Customer | Search by dish or cuisine, filter vegetarian options, save restaurants, apply coupons and track orders. |
| Restaurant | Organise the menu, update availability, fulfil orders, view delivered sales and offer surplus food. |
| NGO | Review assigned pickups, accept donations, record collection and see estimated servings completed. |
| Administrator | Approve restaurants and NGOs, review decisions and monitor orders and donations. |

## How it works

- **Order accuracy.** Express reads prices and availability from PostgreSQL during checkout. It calculates the bill and saves the order and its items in one transaction. Each item keeps its original name and price even if the menu changes later.
- **Donation assignment.** A donor can select an eligible NGO or request automatic assignment. FoodHub chooses the approved, verified NGO in the pickup city with the fewest open requests. The lowest NGO ID breaks a tie.
- **Account access.** The server hashes passwords with scrypt and stores sessions in PostgreSQL. New restaurants and NGOs need verification and admin approval before they can use their dashboards.

## Local setup

Tested with Node.js 24, npm and PostgreSQL 15 on Windows. The commands below use Command Prompt. No PHP server or MySQL import is required.

**Already configured?** Start PostgreSQL, open a terminal in the folder containing `package.json` and run `npm start`. Keep the terminal open. There is no need to repeat the first-time setup.

### 1. Get the code

```bat
git clone https://github.com/AbhiN111/FoodHub-NodeJS.git
cd FoodHub-NodeJS
npm ci
```

If you downloaded a ZIP, extract it, open the folder containing `package.json` and run `npm ci` there.

### 2. Create the database

In pgAdmin, connect to your local PostgreSQL server with an administrator account.

1. Under **Login/Group Roles**, create a role named `foodhub_app`. Give it a unique password, enable **Can login** and leave superuser privileges off.
2. Under **Databases**, create `foodhub_step1` and set its owner to `foodhub_app`.
3. If either already exists, check the existing configuration before making changes.

Keep these exact names. [The connection settings](db.js) restrict this demo to a local database with this role and database name.

### 3. Configure the application

From the project root, create the local settings file only if it is missing.

```bat
if not exist .env copy .env.example .env
```

Open `.env` and set `PGPASSWORD` to the password for `foodhub_app`. Check that `PGHOST` and `PGPORT` match your local PostgreSQL server. The defaults are `127.0.0.1` and `5432`. Keep credentials in `.env` and leave [the template](.env.example) free of secrets.

### 4. Set up the tables, test and start

Run each command separately. Resolve any errors before continuing.

```bat
npm run db:setup
npm test
npm start
```

On a fresh database, setup creates the `foodhub_demo` schema with 12 tables, three sample restaurants, nine dishes and three coupons. If the schema already exists, setup checks its structure and leaves the records in place.

| Open in your browser | Purpose |
| --- | --- |
| [FoodHub](http://127.0.0.1:3000/) | Explore restaurants and menus |
| [Account](http://127.0.0.1:3000/account) | Register or sign in |
| [Admin](http://127.0.0.1:3001/admin) | Set up the first administrator and review applications |

Press **Ctrl+C** to stop both servers. With the default settings, restarting signs users out. Orders, accounts and donations remain in PostgreSQL.

## Demo walkthrough

### Check a bill without placing an order

Register a customer using fictional details. Enter the verification code printed in the server terminal. Open **Dum House**, select **Order from this menu** and add one Chicken Biryani and one Veg Biryani. Apply `FEAST20` and review the total.

| Sample bill | Amount |
| --- | ---: |
| Chicken Biryani + Veg Biryani | ₹240 + ₹180 |
| Delivery | ₹40 |
| Discount of 20% on the dishes | −₹84 |
| **Order total** | **₹376** |

Stop before **Place order** if you only want to check the calculation.

### Complete an order or donation

1. On a fresh database, open the admin page and use the temporary setup code from the terminal to create the first administrator. If one already exists, sign in with that account.
2. Register a restaurant and an NGO in Pune. Verify both accounts and approve them from the admin dashboard. Use a separate browser profile or a private window to work with two roles at once.
3. **Order** — Add a category and dish as the restaurant. Order that dish as a customer, then use the restaurant dashboard to move the order through delivery. Check the customer's history and the restaurant's delivered sales.
4. **Donation** — Offer 10 packed meals for a future pickup in Pune. As the assigned NGO, accept the request, record pickup and mark it complete. Refresh the donor's history to see the change.

The sample restaurants are for browsing and pricing tests. Use your own approved restaurant to manage both sides of an order.

## Tests

Run `npm test` with PostgreSQL running. The six automated checks cover database structure, web assets, menu images and counts, city filtering and invalid menu IDs, dashboard access, and saved order totals. They use temporary local servers and do not place orders.

See the [manual test checklist](docs/TESTING.md) for coupon calculations, mobile layouts, dashboard permissions and pickup scenarios.

## Code guide

| Source | Responsibility |
| --- | --- |
| [start.js](start.js) | Checks the database and starts both HTTP servers |
| [database/](database/) and [db.js](db.js) | Database schema, sample data, connection pool and setup checks |
| [auth/](auth/) | Registration, verification, password recovery and sessions |
| [public/](public/) and [catalog.js](catalog.js) | Restaurant search, menu browsing and catalog API |
| [customer/](customer/) | Customer dashboard and delivery profile |
| [restaurant/](restaurant/) | Menu management, checkout, pricing and order status |
| [donation/](donation/) | NGO selection and pickup workflow |
| [admin/](admin/) | Approvals, review history and activity summaries |
| [tests/](tests/) | Automated checks |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Database connection refused | Start the PostgreSQL service and check `PGPORT`. |
| Password authentication failed | Check the password for `foodhub_app` in `.env`, then restart the app. |
| Web port already in use | Stop the previous FoodHub process before running `npm start` again. |
| No NGO available | Check the pickup city, verification and admin approval, then refresh. |

## Demo limits

Both servers listen on the local computer. Verification codes appear in the terminal by default. Checkout simulates cash on delivery. No payment is processed, no driver is dispatched and no external NGO is contacted.

Use fictional data. Keep passwords, verification codes, personal details and database backups out of Git and screenshots. Review the [sharing checklist](docs/GITHUB.md) before publishing. A public deployment would need additional work on HTTPS, secure cookies, verification, rate limits and monitoring.
